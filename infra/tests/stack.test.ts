import * as Axiom from "@alchemy.run/axiom";
import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Docker from "@alchemy.run/docker";
import * as Neon from "@alchemy.run/neon";
import * as Test from "@alchemy.run/test/Vitest";
import { assert } from "@effect/vitest";
import * as Alchemy from "alchemy";
import { Array, ConfigProvider, Data, Effect, Layer, Option, pipe, Record, Schema } from "effect";
import { SecureRandom } from "effect/crypto";
import { FetchHttpClient } from "effect/http";
import { afterAll as onFinish, vi } from "vite-plus/test";

import { fields } from "@cs-grenade/server/telemetry-names";
import { web } from "@cs-grenade/web/telemetry-names";

import Stack from "../alchemy.run.ts";
import { apiRequestsPerMinute } from "../src/server.ts";
import { localAxiom } from "./axiom.ts";
import { signInToStack } from "./sign-in-to-stack.ts";

vi.mock(import("../src/observability.ts"), async (load) => {
  const actual = await load();

  return { ...actual, Observability: actual.AxiomBindings };
});

const axiom = await localAxiom();

onFinish(() => {
  axiom.close();
});

const stage = `test_${SecureRandom.uuidV4Unsafe().slice(0, 8)}`;
const devPort = 3999;
const appUrl = `http://localhost:${devPort}`;

const config = ConfigProvider.layerAdd(
  ConfigProvider.fromUnknown({
    WEB_DEV_PORT: devPort,
    DISCORD_CLIENT_ID: "test-client",
    DISCORD_CLIENT_SECRET: "test-secret",
  }),
  { asPrimary: true },
);

const { test, beforeAll, afterAll, deploy, destroy } = Test.make({
  dev: true,
  stage,
  providers: Layer.mergeAll(
    Layer.provide(Axiom.providers(), [axiom.credentials, axiom.transport]),
    Layer.provide(Cloudflare.providers(), FetchHttpClient.layer),
    Neon.providers(),
    Docker.providers(),
    Alchemy.RandomProvider(),
  ),
});

class MissingWebUrl extends Data.TaggedError("MissingWebUrl")<{ readonly stage: string }> {
  override get message() {
    return `The test stack has no Web URL. Inspect the Web Worker for stage ${this.stage}.`;
  }
}

const failureKind = (cause: unknown) => (cause instanceof Error ? cause.name : "unknown error");

class StackRequestFailed extends Schema.TaggedError<
  StackRequestFailed,
  { readonly brand: unique symbol }
>()("StackRequestFailed", { path: Schema.String, cause: Schema.Defect() }) {
  override get message() {
    return `The test HTTP request to ${this.path} failed before a response arrived (${failureKind(this.cause)}). Check the Worker logs for this path.`;
  }
}

class WebSocketConnectionFailed extends Data.TaggedError("WebSocketConnectionFailed")<{
  readonly path: string;
}> {
  override get message() {
    return `The Zero WebSocket connection to ${this.path} failed during the opening handshake. Check the zero-cache logs for this path.`;
  }
}

class SetupStatusReadFailed extends Schema.TaggedError<
  SetupStatusReadFailed,
  { readonly brand: unique symbol }
>()("SetupStatusReadFailed", { cause: Schema.Defect() }) {
  override get message() {
    return `The Setup status check failed while reading the response body (${failureKind(this.cause)}). Inspect the /api/setup response body.`;
  }
}

const stackServices = Layer.mergeAll(config, axiom.credentials, axiom.transport);

const configuredStack = Effect.provide(Stack, stackServices);

const deployed = beforeAll(Effect.provide(deploy(configuredStack), axiom.transport), {
  timeout: 300_000,
});

const stack = Effect.gen(function* () {
  const { url, setupUrl } = yield* deployed;
  if (url === undefined) {
    return yield* new MissingWebUrl({ stage });
  }

  return { url, setupUrl };
});

const request = Effect.fn("StackTest.request")(function* (url: string, init?: RequestInit) {
  return yield* Effect.tryPromise({
    try: (signal) => fetch(url, { ...init, signal }),
    catch: (cause) => new StackRequestFailed({ path: new URL(url).pathname, cause }),
  });
});

const setupStatus = Schema.decodeUnknownEffect(
  Schema.fromJsonString(Schema.Struct({ claimed: Schema.Boolean })),
);

afterAll(Effect.provide(destroy(Stack), stackServices));

const openWebSocket = (url: string, { cookie }: { readonly cookie: string }) =>
  Effect.callback<void, WebSocketConnectionFailed>((resume) => {
    const socket = new WebSocket(url, { headers: { Origin: appUrl, Cookie: cookie } });
    socket.addEventListener("open", () => {
      socket.close();
      resume(Effect.void);
    });
    socket.addEventListener("error", () =>
      resume(Effect.fail(new WebSocketConnectionFailed({ path: new URL(url).pathname }))),
    );

    return Effect.sync(() => socket.close());
  });

const readSignedOutRefusal = (url: string) =>
  Effect.callback<string, WebSocketConnectionFailed>((resume) => {
    const socket = new WebSocket(url, { headers: { Origin: appUrl } });
    socket.addEventListener("message", ({ data }) =>
      resume(Effect.succeed(globalThis.String(data))),
    );
    socket.addEventListener("close", () =>
      resume(Effect.fail(new WebSocketConnectionFailed({ path: new URL(url).pathname }))),
    );

    return Effect.sync(() => socket.close());
  });

test(
  "the Web Worker serves the app and routes /api to the Server",
  Effect.gen(function* () {
    const { url } = yield* stack;
    assert.strictEqual(url, appUrl);

    const home = yield* Test.getWhenReady(url, { times: 7 });
    assert.strictEqual(home.status, 200);

    const health = yield* Test.getWhenReady(`${url}/api/health`, { times: 3 });
    const status = yield* health.json;
    assert.deepEqual(status, { status: "ok" });
  }),
  { timeout: 120_000 },
);

test(
  "Web accepts bounded browser telemetry without forwarding request data",
  Effect.gen(function* () {
    const { url } = yield* stack;
    const response = yield* request(`${url}/api/telemetry/browser`, {
      method: "POST",
      headers: {
        origin: url,
        "content-type": "application/json",
        cookie: "session=private-canary",
      },
      body: JSON.stringify([
        { type: "LCP", page: "/", value: 1200 },
        { type: "INP", page: "/", value: 100 },
        { type: "CLS", page: "/", value: 0.1 },
        { type: "exception", kind: "react", name: "TypeError", page: "/maps/$mapId", frames: [] },
        { type: "conversion", format: "webp", durationMillis: 200 },
        { type: "uploadFailure", kind: "radar", reason: "TransportError" },
      ]),
    });
    assert.strictEqual(response.status, 204);

    const browser = () => Array.filter(axiom.requests, ({ body }) => body.includes("browser"));
    yield* axiom.waitFor(
      () =>
        Array.some(browser(), ({ path }) => path === "/v1/metrics") &&
        Array.some(browser(), ({ path }) => path === "/v1/logs"),
    );

    const metricsRequest = Array.findFirst(browser(), ({ path }) => path === "/v1/metrics");
    const metrics = yield* Effect.fromOption(metricsRequest);

    for (const name of [
      "lcp",
      "inp",
      "cls",
      "exceptions",
      "media.conversion.duration",
      "upload.failures",
    ]) {
      assert.isTrue(metrics.body.includes(`browser.${name}`));
    }

    assert.strictEqual(
      Array.some(browser(), ({ body }) => body.includes("Browser exception")),
      true,
    );
    assert.strictEqual(
      Array.some(browser(), ({ body }) => body.includes("private-canary")),
      false,
    );
  }),
  { timeout: 30_000 },
);

test(
  "Alchemy creates scoped Axiom resources and the Workers export safe OTLP to the assigned edge",
  Effect.gen(function* () {
    const { url } = yield* stack;
    const prefix = `cs-grenade-${stage}`;
    const signals = ["traces", "logs", "metrics"];
    const tokenCreation = axiom.creationAt(`/v2/tokens/${prefix}-ingest`);
    const { body: token } = yield* Effect.fromOption(tokenCreation);

    assert.isUndefined(token.orgCapabilities);
    const capabilities = Record.fromIterableWith(signals, (signal) => [
      `${prefix}-${signal}`,
      { ingest: ["create"] },
    ]);
    assert.deepEqual(token.datasetCapabilities, capabilities);

    assert.lengthOf(axiom.dashboards, 1);
    assert.include(JSON.stringify(axiom.dashboards), `${prefix}-metrics`);

    const start = axiom.requests.length;
    const response = yield* request(
      `${url}/api/invites/aaaaaaaaaaaaaaaaaaaaaa?token=private-canary`,
      {
        headers: { cookie: "session=private-canary", "user-agent": "private-canary" },
      },
    );
    assert.strictEqual(response.status, 404);

    const traces = () =>
      pipe(
        axiom.requests,
        Array.drop(start),
        Array.filter(({ path }) => path === "/v1/traces"),
      );
    yield* axiom.waitFor(
      () =>
        Array.some(traces(), ({ body }) => body.includes("/api/invites/:secret")) &&
        Array.some(traces(), ({ body }) => body.includes("/api/*")),
    );
    for (const recorded of [
      "Admission.lookupInviteSecret",
      fields.coldStart,
      web.fields.serverWait,
    ]) {
      assert.isTrue(
        Array.some(traces(), ({ body }) => body.includes(recorded)),
        recorded,
      );
    }

    for (const signal of signals) {
      const datasetCreation = axiom.creationAt(`/v2/datasets/${prefix}-${signal}`);
      const { body: dataset } = yield* Effect.fromOption(datasetCreation);

      assert.strictEqual(dataset.kind, `otel:${signal}:v1`);
    }

    for (const { path, headers, body } of axiom.requests) {
      const signal = path.slice(4);
      assert.strictEqual(headers.authorization, "Bearer ingest-only");
      assert.strictEqual(headers["content-type"], "application/x-protobuf");
      assert.strictEqual(
        headers[signal === "metrics" ? "x-axiom-metrics-dataset" : "x-axiom-dataset"],
        `${prefix}-${signal}`,
      );
      assert.strictEqual(body.includes("private-canary"), false);
      assert.strictEqual(body.includes("aaaaaaaaaaaaaaaaaaaaaa"), false);
    }
  }),
  { timeout: 30_000 },
);

test(
  "the Server writes to the migrated database through Hyperdrive",
  Effect.gen(function* () {
    const { url } = yield* stack;
    // Better Auth saves a started sign-in's OAuth state in the `verification` table:
    // better-auth/dist/context/create-context.mjs
    const response = yield* request(`${url}/api/auth/sign-in/social`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: url },
      body: JSON.stringify({ provider: "discord", callbackURL: "/" }),
    });
    assert.strictEqual(response.status, 200);
  }),
  { timeout: 60_000 },
);

test(
  "the Server lets only a signed-in Zero handshake through to zero-cache",
  Effect.gen(function* () {
    const { url } = yield* stack;
    const plain = yield* request(`${url}/api/sync/v57/connect`);
    assert.strictEqual(plain.status, 426);

    for (const endpoint of ["query", "mutate"]) {
      const callback = yield* request(`${url}/api/sync/${endpoint}`, {
        method: "POST",
        body: "[]",
      });
      assert.strictEqual(callback.status, 401);
    }

    const stats = yield* request(`${url}/api/sync/statz`);
    assert.strictEqual(stats.status, 404);

    const socketUrl = `${url.replace(/^http/, "ws")}/api/sync/v57/connect`;
    const refusal = yield* Effect.timeout(readSignedOutRefusal(socketUrl), "10 seconds");
    assert.include(refusal, '"Unauthorized"');

    const cookie = yield* signInToStack(stage);
    yield* Effect.timeout(openWebSocket(socketUrl, { cookie }), "150 seconds");

    const startup = () =>
      Array.findFirst(
        axiom.requests,
        ({ path, body }) => path === "/v1/logs" && body.includes("Starting zero-cache"),
      );
    yield* axiom.waitFor(
      () =>
        Option.isSome(startup()) &&
        Array.some(axiom.requests, ({ body }) => body.includes("ZeroCache.proxy")),
    );
    const { headers } = yield* Effect.fromOption(startup());

    assert.strictEqual(headers.authorization, "Bearer ingest-only");
    assert.strictEqual(headers["x-axiom-dataset"], `cs-grenade-${stage}-logs`);
  }),
  { timeout: 180_000 },
);

test(
  "an unclaimed Instance offers its setup link, and unknown Invites are not found",
  Effect.gen(function* () {
    const { url, setupUrl } = yield* stack;
    const link = new URL(setupUrl);
    assert.strictEqual(link.origin + link.pathname, `${url}/setup`);
    assert.strictEqual(/^[0-9a-f]{64}$/.test(link.searchParams.get("token") ?? ""), true);

    const setup = yield* request(`${url}/api/setup`);
    assert.strictEqual(setup.status, 200);
    const body = yield* Effect.tryPromise({
      try: () => setup.text(),
      catch: (cause) => new SetupStatusReadFailed({ cause }),
    });
    const status = yield* setupStatus(body);
    assert.deepEqual(status, { claimed: false });

    const invite = yield* request(`${url}/api/invites/aaaaaaaaaaaaaaaaaaaaaa`);
    assert.strictEqual(invite.status, 404);
  }),
  { timeout: 60_000 },
);

test(
  "one network can't flood the public API, but can still check its session and leaves other networks unaffected",
  Effect.gen(function* () {
    const { url } = yield* stack;
    const statusOf = Effect.fnUntraced(function* ({
      path,
      address,
    }: {
      readonly path: string;
      readonly address: string;
    }) {
      const { status } = yield* request(`${url}${path}`, {
        headers: { "cf-connecting-ip": address },
      });

      return status;
    });

    const floodingNetwork = "203.0.113.7";
    const moreThanTwoMinutesAllow = Array.replicate(
      { path: "/api/setup", address: floodingNetwork },
      2 * apiRequestsPerMinute + 1,
    );
    const statuses = yield* Effect.forEach(moreThanTwoMinutesAllow, statusOf, { concurrency: 10 });
    assert.include(statuses, 200);
    assert.include(statuses, 429);

    const sessionStatus = yield* statusOf({
      path: "/api/auth/get-session",
      address: floodingNetwork,
    });
    assert.strictEqual(sessionStatus, 200);

    const otherNetworkStatus = yield* statusOf({ path: "/api/setup", address: "198.51.100.7" });
    assert.strictEqual(otherNetworkStatus, 200);
  }),
  { timeout: 30_000 },
);

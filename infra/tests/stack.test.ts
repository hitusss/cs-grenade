import { randomUUID } from "node:crypto";
import * as Axiom from "@alchemy.run/axiom";
import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Docker from "@alchemy.run/docker";
import * as Neon from "@alchemy.run/neon";
import * as Test from "@alchemy.run/test/Vitest";
import { expect } from "@effect/vitest";
import * as Alchemy from "alchemy";
import * as ConfigProvider from "effect/ConfigProvider";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import { vi, afterAll as onFinish } from "vite-plus/test";

import Stack from "../alchemy.run.ts";
import { localAxiom } from "./axiom.ts";

vi.mock(import("../src/observability.ts"), async (load) => {
  const actual = await load();
  return { ...actual, Observability: actual.AxiomBindings };
});
const axiom = await localAxiom();
onFinish(() => {
  axiom.close();
});
const stage = `test_${randomUUID().slice(0, 8)}`;
const appUrl = "http://localhost:3999";
const config = ConfigProvider.layerAdd(
  ConfigProvider.fromUnknown({
    AXIOM_TRACE_RATIO: 1,
    BETTER_AUTH_URL: appUrl,
    DISCORD_CLIENT_ID: "test-client",
    DISCORD_CLIENT_SECRET: "test-secret",
  }),
  { asPrimary: true },
);

const { test, beforeAll, afterAll, deploy, destroy } = Test.make({
  dev: true,
  stage,
  providers: Layer.mergeAll(
    Axiom.providers().pipe(Layer.provide(axiom.credentials)),
    Cloudflare.providers(),
    Neon.providers(),
    Docker.providers(),
    Alchemy.RandomProvider(),
  ),
});

class StackTestError extends Schema.TaggedError<
  StackTestError,
  { readonly brand: unique symbol }
>()("StackTestError", {
  message: Schema.String,
  cause: Schema.optional(Schema.Defect()),
}) {}

const deployed = beforeAll(deploy(Stack.pipe(Effect.provide([config, axiom.credentials]))), {
  timeout: 300_000,
});
const stack = deployed.pipe(
  Effect.flatMap(({ url, setupUrl }) =>
    Effect.all({ url: Effect.fromNullishOr(url), setupUrl: Effect.succeed(setupUrl) }),
  ),
  Effect.mapError(() => new StackTestError({ message: "The stack has no Web URL" })),
);

const request = Effect.fn("StackTest.request")(function* (url: string, init?: RequestInit) {
  return yield* Effect.tryPromise({
    try: (signal) => fetch(url, { ...init, signal }),
    catch: (cause) => new StackTestError({ message: `${url} failed`, cause }),
  });
});
const setupStatus = Schema.decodeUnknownEffect(
  Schema.fromJsonString(Schema.Struct({ claimed: Schema.Boolean })),
);
afterAll(destroy(Stack).pipe(Effect.provide([config, axiom.credentials])));

const openWebSocket = (url: string) =>
  Effect.callback<void, StackTestError>((resume) => {
    const socket = new WebSocket(url, { headers: { Origin: appUrl } });
    socket.addEventListener("open", () => {
      socket.close();
      resume(Effect.void);
    });
    socket.addEventListener("error", () =>
      resume(Effect.fail(new StackTestError({ message: `${url} refused` }))),
    );
    return Effect.sync(() => socket.close());
  });

test(
  "the Web Worker serves the app and routes /api to the Server",
  Effect.gen(function* () {
    const { url } = yield* stack;
    expect(url).toBe(appUrl);

    const home = yield* Test.getWhenReady(url, { times: 7 });
    expect(home.status).toBe(200);

    const health = yield* Test.getWhenReady(`${url}/api/health`, { times: 3 });
    expect(yield* health.json).toEqual({ status: "ok" });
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
        { type: "LCP", value: 1200 },
        { type: "INP", value: 100 },
        { type: "CLS", value: 0.1 },
        { type: "exception", kind: "react" },
        { type: "connection", state: "connected" },
        { type: "conversion", format: "webp", outcome: "success", durationMs: 200 },
      ]),
    });
    expect(response.status).toBe(204);
    const browser = () => axiom.requests.filter(({ body }) => body.includes("browser"));
    yield* axiom.waitFor(
      () =>
        browser().some(({ path }) => path === "/v1/metrics") &&
        browser().some(({ path }) => path === "/v1/logs"),
    );
    const metrics = browser().find(({ path }) => path === "/v1/metrics");
    for (const name of [
      "lcp",
      "inp",
      "cls",
      "exceptions",
      "zero.connection.states",
      "media.conversion.duration",
    ]) {
      expect(metrics?.body.includes(`browser.${name}`)).toBe(true);
    }
    expect(browser().some(({ body }) => body.includes("Browser exception"))).toBe(true);
    expect(browser().some(({ body }) => body.includes("private-canary"))).toBe(false);
  }),
  { timeout: 30_000 },
);

test(
  "Alchemy creates scoped Axiom resources and the Workers export safe OTLP to the assigned edge",
  Effect.gen(function* () {
    const { url } = yield* stack;
    const prefix = `cs-grenade-${stage}`;
    const signals = ["traces", "logs", "metrics"];
    const token = axiom.resources.get(`/v2/tokens/${prefix}-ingest`);
    expect(token?.orgCapabilities).toBeUndefined();
    expect(token?.datasetCapabilities).toEqual(
      Object.fromEntries(signals.map((signal) => [`${prefix}-${signal}`, { ingest: ["create"] }])),
    );
    const start = axiom.requests.length;
    const response = yield* request(
      `${url}/api/invites/aaaaaaaaaaaaaaaaaaaaaa?token=private-canary`,
      {
        headers: { cookie: "session=private-canary", "user-agent": "private-canary" },
      },
    );
    expect(response.status).toBe(404);
    for (const signal of ["traces", "metrics"]) {
      const exports = () =>
        axiom.requests.slice(start).filter(({ path }) => path === `/v1/${signal}`);
      yield* axiom.waitFor(
        () =>
          exports().some(({ body }) => body.includes("/api/invites/:inviteId")) &&
          exports().some(({ body }) => body.includes("/api/*")),
      );
      if (signal === "traces") {
        expect(exports().some(({ body }) => body.includes("invites.preview"))).toBe(true);
      }
    }
    for (const signal of signals) {
      expect(axiom.resources.get(`/v2/datasets/${prefix}-${signal}`)?.kind).toBe(
        `otel:${signal}:v1`,
      );
    }
    for (const { path, headers, body } of axiom.requests) {
      const signal = path.slice(4);
      expect(headers.authorization).toBe("Bearer ingest-only");
      expect(headers["content-type"]).toBe("application/x-protobuf");
      expect(headers[signal === "metrics" ? "x-axiom-metrics-dataset" : "x-axiom-dataset"]).toBe(
        `${prefix}-${signal}`,
      );
      expect(body.includes("private-canary")).toBe(false);
      expect(body.includes("aaaaaaaaaaaaaaaaaaaaaa")).toBe(false);
    }
  }),
  { timeout: 30_000 },
);

test(
  "the Server writes to the migrated database through Hyperdrive",
  Effect.gen(function* () {
    const { url } = yield* stack;
    // Starting a Discord sign-in stores its OAuth state in `verification`.
    const response = yield* request(`${url}/api/auth/sign-in/social`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: url },
      body: JSON.stringify({ provider: "discord", callbackURL: "/" }),
    });
    expect(response.status).toBe(200);
  }),
  { timeout: 60_000 },
);

test(
  "the Server lets only the Zero handshake through to zero-cache",
  Effect.gen(function* () {
    const { url } = yield* stack;
    const plain = yield* request(`${url}/api/sync/v57/connect`);
    expect(plain.status).toBe(426);
    for (const endpoint of ["query", "mutate"]) {
      const callback = yield* request(`${url}/api/sync/${endpoint}`, {
        method: "POST",
        body: "[]",
      });
      expect(callback.status).toBe(401);
    }
    const stats = yield* request(`${url}/api/sync/statz`);
    expect(stats.status).toBe(404);

    yield* openWebSocket(`${url.replace(/^http/, "ws")}/api/sync/v57/connect`).pipe(
      Effect.timeout("150 seconds"),
    );
    const startup = () =>
      axiom.requests.find(
        ({ path, body }) => path === "/v1/logs" && body.includes("Starting zero-cache"),
      );
    yield* axiom.waitFor(
      () =>
        startup() !== undefined &&
        axiom.requests.some(({ body }) => body.includes("ZeroCache.proxy")),
    );
    expect(startup()?.headers.authorization).toBe("Bearer ingest-only");
    expect(startup()?.headers["x-axiom-dataset"]).toBe(`cs-grenade-${stage}-logs`);
  }),
  { timeout: 180_000 },
);

test(
  "an unclaimed installation offers its setup link, and unknown Invites are not found",
  Effect.gen(function* () {
    const { url, setupUrl } = yield* stack;
    expect(Redacted.isRedacted(setupUrl)).toBe(true);
    const link = new URL(Redacted.value(setupUrl));
    expect(link.origin + link.pathname).toBe(`${url}/setup`);
    expect(/^[0-9a-f]{64}$/.test(link.searchParams.get("token") ?? "")).toBe(true);

    const setup = yield* request(`${url}/api/setup`);
    expect(setup.status).toBe(200);
    const body = yield* Effect.tryPromise({
      try: () => setup.text(),
      catch: (cause) => new StackTestError({ message: "Could not read setup status", cause }),
    });
    expect(yield* setupStatus(body)).toEqual({ claimed: false });

    const invite = yield* request(`${url}/api/invites/aaaaaaaaaaaaaaaaaaaaaa`);
    expect(invite.status).toBe(404);
  }),
  { timeout: 60_000 },
);

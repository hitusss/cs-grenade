import { randomUUID } from "node:crypto";
import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Docker from "@alchemy.run/docker";
import * as Neon from "@alchemy.run/neon";
import * as Test from "@alchemy.run/test/Vitest";
import { expect } from "@effect/vitest";
import * as Alchemy from "alchemy";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import { vi } from "vite-plus/test";

import Stack from "../alchemy.run.ts";

const appUrl = "http://localhost:3999";
vi.stubEnv("BETTER_AUTH_URL", appUrl);
vi.stubEnv("DISCORD_CLIENT_ID", "test-client");
vi.stubEnv("DISCORD_CLIENT_SECRET", "test-secret");

const { test, beforeAll, afterAll, deploy, destroy } = Test.make({
  dev: true,
  stage: `test_${randomUUID().slice(0, 8)}`,
  providers: Layer.mergeAll(
    Cloudflare.providers(),
    Neon.providers(),
    Docker.providers(),
    Alchemy.RandomProvider(),
  ),
});

class StackTestError extends Schema.TaggedError<StackTestError>()("StackTestError", {
  message: Schema.String,
  cause: Schema.optional(Schema.Defect()),
}) {}

const deployed = beforeAll(deploy(Stack), { timeout: 300_000 });
const stack = deployed.pipe(
  Effect.flatMap(({ url, setupUrl }) =>
    Effect.all({ url: Effect.fromNullishOr(url), setupUrl: Effect.succeed(setupUrl) }),
  ),
  Effect.mapError(() => new StackTestError({ message: "The stack has no Web URL" })),
);

const request = (url: string, init?: RequestInit) =>
  Effect.tryPromise({
    try: (signal) => fetch(url, { ...init, signal }),
    catch: (cause) => new StackTestError({ message: `${url} failed`, cause }),
  });
afterAll(destroy(Stack));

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

    // The first connection starts the container and waits for the initial replica sync.
    yield* openWebSocket(`${url.replace(/^http/, "ws")}/api/sync/v57/connect`).pipe(
      Effect.timeout("150 seconds"),
    );
  }),
  { timeout: 180_000 },
);

test(
  "an unclaimed installation offers its setup link, and unknown Invites are not found",
  Effect.gen(function* () {
    const { url, setupUrl } = yield* stack;
    expect(setupUrl).toMatch(new RegExp(`^${url}/setup\\?token=[0-9a-f]{64}$`));

    const setup = yield* request(`${url}/api/setup`);
    expect(yield* Effect.promise(() => setup.json())).toEqual({ claimed: false });

    const invite = yield* request(`${url}/api/invites/aaaaaaaaaaaaaaaaaaaaaa`);
    expect(invite.status).toBe(404);
  }),
  { timeout: 60_000 },
);

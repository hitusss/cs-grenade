import { createHmac } from "node:crypto";
import { assert, describe, it } from "@effect/vitest";
import { assertSome } from "@effect/vitest/utils";
import { drizzle } from "drizzle-orm/node-postgres";
import { Array, ConfigProvider, Effect, Fiber, Layer, Logger, References } from "effect";
import { HttpServerRequest, HttpServerResponse } from "effect/http";
import { Pool } from "pg";
import { vi } from "vite-plus/test";

import { Database } from "@cs-grenade/db";
import { relations } from "@cs-grenade/db/relations";
import { errorCodeField, errorCodeOf } from "@cs-grenade/observability/error-code";

import { requestConfig } from "@/config";
import { Auth } from "@/features/auth/auth";
import { respondToAuth } from "@/features/auth/handlers";
import { messages } from "@/features/auth/telemetry-names";
import { streamedBody } from "./streamed-body.ts";

const kibibyte = new Uint8Array(1024);

const send = Effect.fnUntraced(function* (init: RequestInit) {
  const handler = vi.fn(async (request: globalThis.Request) => {
    const body = await request.text();

    return Response.json({ body, hasBody: request.body !== null });
  });
  const request = new globalThis.Request("http://server.test/api/auth/sign-in/social", init);

  const response = yield* respondToAuth.pipe(
    Effect.provideService(HttpServerRequest.HttpServerRequest, HttpServerRequest.fromWeb(request)),
    Effect.provideService(Auth, Auth.of({ handler, userId: () => Effect.succeedNone })),
  );

  return { response: HttpServerResponse.toWeb(response), handler };
});

describe("Auth requests", () => {
  it.effect("reach Better Auth with their method, headers and body", () =>
    Effect.gen(function* () {
      const { response, handler } = yield* send({
        method: "POST",
        headers: { "content-type": "application/json", cookie: "session=1" },
        body: '{"provider":"discord"}',
      });

      const received = yield* Effect.promise(() => response.json());
      assert.deepEqual(received, { body: '{"provider":"discord"}', hasBody: true });

      const request = handler.mock.calls[0]?.[0];
      assert.strictEqual(request?.method, "POST");
      assert.strictEqual(request?.headers.get("cookie"), "session=1");
    }),
  );

  it.effect("without a body stay without one", () =>
    Effect.gen(function* () {
      for (const method of ["GET", "POST"]) {
        const { response } = yield* send({ method });
        const received = yield* Effect.promise(() => response.json());
        assert.deepEqual(received, { body: "", hasBody: false });
      }
    }),
  );

  it.effect("with a body over 64 KiB are refused without reading the rest", () =>
    Effect.gen(function* () {
      const body = streamedBody({ chunk: kibibyte, chunks: 1000 });

      const { response, handler } = yield* send(body.init);
      assert.strictEqual(response.status, 413);
      assert.isEmpty(handler.mock.calls);
      assert.strictEqual(body.sent(), 65);
    }),
  );
});

describe("Session lookups", () => {
  const secret = "test-secret-that-is-long-enough-for-better-auth";
  const config = requestConfig(
    {
      APP_ORIGIN: "http://server.test",
      BETTER_AUTH_SECRET: secret,
      OWNER_SETUP_TOKEN: "test-setup-token",
      ZERO_API_KEY: "test-zero-api-key",
      DISCORD_CLIENT_ID: "test-client",
      DISCORD_CLIENT_SECRET: "test-secret",
    },
    "postgres://unused.test/app",
  );
  const token = "session-token";
  const signature = createHmac("sha256", secret).update(token).digest("base64");
  const headers = new Headers({
    cookie: `better-auth.session_token=${encodeURIComponent(`${token}.${signature}`)}`,
  });

  const lookup = () => {
    const logged: unknown[] = [];
    const logs = Logger.layer([
      Logger.make(({ fiber, message }) => {
        const annotations = fiber.getRef(References.CurrentLogAnnotations);
        logged.push([globalThis.String(message), annotations[errorCodeField]]);
      }),
    ]);
    let loseConnection = () => {};
    const query = vi.fn(
      () =>
        new Promise<never>((_resolve, reject) => {
          loseConnection = () => reject(new Error("Connection terminated unexpectedly"));
        }),
    );
    const client = new Pool();
    client.query = query;
    const database = Layer.succeed(Database, drizzle({ client, relations }));

    const userId = Effect.gen(function* () {
      const auth = yield* Auth;

      return yield* auth.userId(headers);
    }).pipe(
      Effect.provide(Layer.provide(Auth.layer, database)),
      Effect.provide([ConfigProvider.layer(config), logs]),
    );

    return { userId, query, logged, loseConnection: () => loseConnection() };
  };

  it.effect("that fail are reported with the reason", () =>
    Effect.gen(function* () {
      const { userId, query, logged, loseConnection } = lookup();
      const pending = yield* Effect.forkScoped(Effect.flip(userId), { startImmediately: true });
      yield* Effect.promise(() => vi.waitUntil(() => Array.isArrayNonEmpty(query.mock.calls)));

      loseConnection();
      const failure = yield* Fiber.join(pending);

      assert.strictEqual(failure._tag, "AuthError");
      assertSome(errorCodeOf(failure), "ECONNRESET");
      assert.deepEqual(logged[0], [messages.authError, "ECONNRESET"]);
    }),
  );

  it.effect("that end because the visitor left aren't reported as errors", () =>
    Effect.gen(function* () {
      const { userId, query, logged, loseConnection } = lookup();
      const pending = yield* Effect.forkScoped(userId, { startImmediately: true });
      yield* Effect.promise(() => vi.waitUntil(() => Array.isArrayNonEmpty(query.mock.calls)));

      yield* Fiber.interrupt(pending);
      loseConnection();
      yield* Effect.promise(() => new Promise((resolve) => setTimeout(resolve, 20)));

      assert.isEmpty(logged);
    }),
  );
});

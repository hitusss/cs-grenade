import type { Socket } from "node:net";

import { once } from "node:events";
import { createServer } from "node:net";
import { assert, it } from "@effect/vitest";
import { assertSome } from "@effect/vitest/utils";
import { Array, Effect, Option, Schema } from "effect";
import { Pool } from "pg";

import { errorCodeOf } from "@cs-grenade/observability/error-code";

const TcpAddress = Schema.Struct({ port: Schema.Int });

const poolFor = Effect.fnUntraced(function* (onConnection: (socket: Socket) => void) {
  const sockets = new globalThis.Set<Socket>();
  const server = yield* Effect.acquireRelease(
    Effect.sync(() =>
      createServer((socket) => {
        sockets.add(socket);
        onConnection(socket);
      }),
    ),
    (server) =>
      Effect.sync(() => {
        for (const socket of sockets) {
          socket.destroy();
        }

        server.close();
      }),
  );
  server.listen(0, "127.0.0.1");
  yield* Effect.promise(() => once(server, "listening"));
  const { port } = yield* Schema.decodeUnknownEffect(TcpAddress)(server.address());

  return new Pool({ host: "127.0.0.1", port, max: 1, connectionTimeoutMillis: 50 });
});

const failedQuery = (pool: Pool) => Effect.flip(Effect.tryPromise(() => pool.query("select 1")));

it.live("a database that never answers is recorded as a timeout, also by queries that wait", () =>
  Effect.gen(function* () {
    const pool = yield* poolFor(() => {});

    const failures = yield* Effect.all([failedQuery(pool), failedQuery(pool)], {
      concurrency: "unbounded",
    });

    assert.deepEqual(Array.map(failures, errorCodeOf), [
      Option.some("ETIMEDOUT"),
      Option.some("ETIMEDOUT"),
    ]);
  }),
);

it.live("a database that hangs up is recorded as a lost connection", () =>
  Effect.gen(function* () {
    const pool = yield* poolFor((socket) => socket.end());

    const failure = yield* failedQuery(pool);

    assertSome(errorCodeOf(failure), "ECONNRESET");
  }),
);

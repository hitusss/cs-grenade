import { assert, it } from "@effect/vitest";
import { sql } from "drizzle-orm";
import { ConfigProvider, Effect, Logger } from "effect";
import { afterEach, vi } from "vite-plus/test";

import { Database } from "@cs-grenade/db";

vi.mock("pg", async (importOriginal) => {
  const { EventEmitter } = await import("node:events");
  const pg = await importOriginal<typeof import("pg")>();

  class CloudflareClient extends EventEmitter {
    _queryable = true;
    _ending = false;

    connect(done: (error?: Error) => void) {
      done();
    }

    query(_config: unknown, _values: unknown, done: (error: null, result: object) => void) {
      done(null, { rows: [] });
    }

    end(done: () => void) {
      this.emit("error", new Error("Stream was cancelled."));
      done();
    }
  }

  class Pool extends pg.Pool {
    constructor(config?: import("pg").PoolConfig) {
      super(Object.assign({}, config, { Client: CloudflareClient }));
    }
  }

  return { ...pg, default: { ...pg, Pool }, Pool };
});

afterEach(() => {
  vi.useRealTimers();
});

it.effect("a request that waits long after its last query doesn't report a lost connection", () =>
  Effect.gen(function* () {
    vi.useFakeTimers();
    const logged: unknown[] = [];
    const logs = Logger.layer([Logger.make(({ message }) => logged.push(message))]);
    const config = ConfigProvider.layer(
      ConfigProvider.fromUnknown({ [Database.urlKey]: "postgres://db.test/app" }),
    );

    yield* Effect.gen(function* () {
      const database = yield* Database;
      yield* Effect.promise(() => database.execute(sql`select 1`));
      yield* Effect.promise(() => vi.advanceTimersByTimeAsync(60_000));
    }).pipe(Effect.provide(Database.layer), Effect.provide([config, logs]));

    assert.isEmpty(logged);
  }),
);

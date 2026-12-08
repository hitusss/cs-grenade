import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import * as Config from "effect/Config";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";
import { Pool } from "pg";

import { relations } from "./relations.ts";

export class Database extends Context.Service<Database, NodePgDatabase<typeof relations>>()(
  "@cs-grenade/db/Database",
) {
  static readonly layer = Layer.effect(
    Database,
    Effect.gen(function* () {
      const url = yield* Config.Redacted("DATABASE_URL");
      const runFork = Effect.runForkWith(yield* Effect.context<never>());
      const pool = yield* Effect.acquireRelease(
        Effect.sync(() => {
          const pool = new Pool({
            connectionString: Redacted.value(url),
            max: 1,
            connectionTimeoutMillis: 5_000,
          });
          // Idle socket failures otherwise emit an unhandled EventEmitter error.
          pool.on("error", (error) => {
            if (!pool.ending) runFork(Effect.logError("Idle PostgreSQL connection lost", error));
          });
          return pool;
        }),
        (pool) => Effect.tryPromise(() => pool.end()).pipe(Effect.ignore({ log: true })),
      );
      return drizzle({ client: pool, relations });
    }),
  );
}

import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Config, Context, Effect, Layer, Redacted } from "effect";
import { Pool } from "pg";

import { errorCodeAttributesOf } from "@cs-grenade/observability/error-code";
import { failureAttributesOf } from "@cs-grenade/observability/policy";

import { relations } from "./relations.ts";

export const databaseMessages = {
  idleConnectionLost:
    "An idle PostgreSQL connection was lost. Check PostgreSQL availability and network connectivity.",
  shutdownFailed: "PostgreSQL pool shutdown failed. Check PostgreSQL for connections left open.",
};

export class Database extends Context.Service<Database, NodePgDatabase<typeof relations>>()(
  "@cs-grenade/db/Database",
) {
  static readonly urlKey = "DATABASE_URL";
  static readonly layer = Layer.effect(
    Database,
    Effect.gen(function* () {
      const url = yield* Config.Redacted(Database.urlKey);
      const context = yield* Effect.context<never>();
      const runFork = Effect.runForkWith(context);

      const pool = yield* Effect.acquireRelease(
        Effect.sync(() => {
          const pool = new Pool({
            connectionString: Redacted.value(url),
            max: 1,
            connectionTimeoutMillis: 5_000,
            idleTimeoutMillis: 0,
          });
          // Idle socket failures otherwise emit an unhandled EventEmitter error.
          pool.on("error", (error) => {
            if (!pool.ending) {
              runFork(
                Effect.annotateLogs(
                  Effect.logError(databaseMessages.idleConnectionLost),
                  errorCodeAttributesOf(error),
                ),
              );
            }
          });

          return pool;
        }),
        (pool) =>
          Effect.tryPromise(() => pool.end()).pipe(
            Effect.catchTag("UnknownError", (error) =>
              Effect.annotateLogs(
                Effect.logWarning(databaseMessages.shutdownFailed),
                failureAttributesOf(error),
              ),
            ),
            Effect.satisfiesErrorType<never>(),
          ),
      );

      return drizzle({ client: pool, relations });
    }),
  );
}

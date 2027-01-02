import type { UserId } from "@cs-grenade/contracts/auth";
import type { ServerSyncContext } from "@cs-grenade/sync";
import type { AnyCustomQuery } from "@rocicorp/zero";
import type { MutateResponse, QueryResponse } from "@rocicorp/zero/server";

import { mustGetQuery } from "@rocicorp/zero";
import { handleMutateRequest, handleQueryRequest } from "@rocicorp/zero/server";
import { zeroDrizzle } from "@rocicorp/zero/server/adapters/drizzle";
import { Array, Effect, Option, Schema } from "effect";

import { Database } from "@cs-grenade/db";
import { errorCodeAttributesOf } from "@cs-grenade/observability/error-code";
import { failureAttributesOf } from "@cs-grenade/observability/policy";
import { queries, runMutationWithFreshAccess, schema } from "@cs-grenade/sync";

import { MemberAccess } from "@/features/access/member-access";
import { observeOperation } from "@/operation-telemetry";
import { recordBatch, recordBatchFailure } from "./batch-telemetry.ts";
import { isLostRace } from "./is-lost-race.ts";
import { mutationTelemetry } from "./mutation-telemetry.ts";
import { applyQueryLimits, RequestedQuery } from "./query-limits.ts";
import { batchOperations, messages, operations } from "./telemetry-names.ts";

class SyncError extends Schema.TaggedError<SyncError, { readonly brand: unique symbol }>()(
  "SyncError",
  {
    operation: Schema.String,
    cause: Schema.Defect(),
  },
) {}

export const syncErrors = {
  [SyncError.identifier]: "sync",
} as const;

const tryZero = <A extends QueryResponse | MutateResponse>(
  key: keyof typeof batchOperations,
  run: () => Promise<A>,
) => {
  const operation = batchOperations[key];

  return Effect.tryPromise({
    try: run,
    catch: (cause) => new SyncError({ operation, cause }),
  }).pipe(
    observeOperation.sync[key],
    Effect.tapError((error) =>
      recordBatchFailure(operation, { reason: "internal", details: failureAttributesOf(error) }),
    ),
    Effect.tap((body) => recordBatch(operation, body)),
  );
};

const decodeQueryBatch = Schema.decodeUnknownSync(
  Schema.Tuple([Schema.Literal("transform"), Schema.Array(RequestedQuery)]),
);

export const queryBatch = Effect.fn(operations.query)(function* (
  request: globalThis.Request,
  userId: UserId,
) {
  const members = yield* MemberAccess;
  const access = yield* members.load(userId);
  const ctx: ServerSyncContext = { location: "server", userId, access };

  return yield* tryZero("query", async () => {
    const [kind, requested] = decodeQueryBatch(await request.json());
    const { accepted, refused } = applyQueryLimits(requested);

    const response = await handleQueryRequest({
      handler: (name, args) => {
        const query: AnyCustomQuery = mustGetQuery(queries, name);

        return query.fn({ args, ctx });
      },
      schema,
      logLevel: "error",
      query: new URL(request.url).searchParams,
      body: [kind, accepted],
      userID: userId,
    });

    return "queries" in response
      ? { ...response, queries: [...response.queries, ...refused] }
      : response;
  });
});

export const mutateBatch = Effect.fn(operations.mutate)(function* (
  request: globalThis.Request,
  userId: UserId,
) {
  const database = yield* Database;
  const context = yield* Effect.context<never>();
  const runFork = Effect.runForkWith(context);
  const runMutation = Effect.runPromiseWith(context);

  return yield* tryZero("mutate", () =>
    handleMutateRequest({
      dbProvider: zeroDrizzle(schema, database),
      logLevel: "error",
      logSink: {
        log: (_level: string, _context: unknown, ...details: ReadonlyArray<unknown>) => {
          const error = Option.getOrUndefined(Array.last(details));
          runFork(
            Effect.annotateLogs(
              Effect.logError(messages.mutationError),
              errorCodeAttributesOf(error),
            ),
          );
        },
      },
      handler: async (transact, { name }) => {
        const telemetry = mutationTelemetry(name);
        const response = await transact((tx, mutatorName, args) => {
          tx.retryOn(isLostRace);

          return runMutation(
            telemetry.observe(runMutationWithFreshAccess(tx, { userId, name: mutatorName, args })),
          );
        });
        await runMutation(telemetry.checkResult(response.result));

        return response;
      },
      request,
      userID: userId,
    }),
  );
});

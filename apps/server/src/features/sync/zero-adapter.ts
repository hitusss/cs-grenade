import type { UserId } from "@cs-grenade/contracts/auth";
import type { AnyCustomQuery } from "@rocicorp/zero";

import { mustGetQuery } from "@rocicorp/zero";
import {
  handleMutateRequest,
  handleQueryRequest,
  type MutateResponse,
  type QueryResponse,
} from "@rocicorp/zero/server";
import { zeroDrizzle } from "@rocicorp/zero/server/adapters/drizzle";
import { Array, Effect, Metric, Option, pipe, Predicate, Schema } from "effect";

import { Database } from "@cs-grenade/db";
import { requestFields } from "@cs-grenade/observability";
import { operationField } from "@cs-grenade/observability/dependency";
import { errorCodeAttributesOf } from "@cs-grenade/observability/error-code";
import { outcomeField } from "@cs-grenade/observability/outcome";
import {
  queries,
  runMutationWithFreshAccess,
  schema,
  type ServerSyncContext,
} from "@cs-grenade/sync";

import { MemberAccess } from "@/features/access/member-access";
import { observeOperation } from "@/operation-telemetry";
import { mutationTelemetry } from "./mutation-telemetry.ts";
import { applyQueryLimits, RequestedQuery } from "./query-limits.ts";
import { batchOperations, fields, messages, metrics, operations } from "./telemetry-names.ts";

export class SyncError extends Schema.TaggedError<SyncError, { readonly brand: unique symbol }>()(
  "SyncError",
  {
    operation: Schema.String,
    cause: Schema.Defect(),
  },
) {}

export const syncErrors = {
  [SyncError.identifier]: "sync",
} as const;

const syncFailures = Metric.counter(metrics.syncFailures, { incremental: true });
const syncRepeats = Metric.counter(metrics.syncRepeats, { incremental: true });

const syncOperations = Metric.counter(metrics.syncOperations, { incremental: true });
const batchFailures = Metric.counter(metrics.syncBatchFailures, { incremental: true });

type SyncOperation = (typeof batchOperations)[keyof typeof batchOperations];

const messagesForBatchFailure = {
  database: messages.syncDatabaseFailed,
  timeout: messages.syncTimedOut,
  internal: messages.syncFailed,
} as const;

const recordBatchFailure = Effect.fnUntraced(function* (operation: SyncOperation, reason: string) {
  const attributes = { [operationField]: operation, [requestFields.errorType]: reason };
  yield* Metric.update(Metric.withAttributes(batchFailures, attributes), 1);
  yield* Effect.annotateCurrentSpan({ ...attributes, [outcomeField]: "failure" });
  if (reason === "database" || reason === "internal" || reason === "timeout") {
    yield* Effect.annotateLogs(Effect.logError(messagesForBatchFailure[reason]), attributes);
  }
});

const isRepeat = (reason: string) => reason === "alreadyProcessed";

const recordSync = Effect.fnUntraced(function* (
  operation: SyncOperation,
  body: QueryResponse | MutateResponse,
) {
  if ("reason" in body) {
    return yield* recordBatchFailure(operation, body.reason);
  }

  if ("error" in body) {
    return yield* recordBatchFailure(operation, body.error);
  }

  if (globalThis.Array.isArray(body) && body[0] === "transformFailed") {
    return yield* recordBatchFailure(operation, body[1].reason);
  }

  let results;
  if ("queries" in body) {
    results = body.queries;
  } else if ("mutations" in body) {
    results = Array.map(body.mutations, ({ result }) => result);
  } else {
    results = body[1];
  }

  const kind = "mutations" in body ? "MutateResponse" : "QueryResponse";
  const batchResults: ReadonlyArray<(typeof results)[number]> = results;
  const reasons = pipe(
    batchResults,
    Array.filter((result) => "error" in result),
    Array.map((result) => result.error),
  );
  const repeats = Array.filter(reasons, isRepeat);
  const failures = Array.filter(reasons, Predicate.not(isRepeat));
  const failuresByReason = Array.groupBy(failures, (reason) => reason);

  yield* Metric.update(
    Metric.withAttributes(syncOperations, { [fields.syncKind]: kind }),
    results.length,
  );
  if (Array.isArrayNonEmpty(repeats)) {
    yield* Metric.update(
      Metric.withAttributes(syncRepeats, { [fields.syncKind]: kind }),
      repeats.length,
    );
  }
  for (const [reason, errors] of globalThis.Object.entries(failuresByReason)) {
    yield* Metric.update(
      Metric.withAttributes(syncFailures, {
        [fields.syncKind]: kind,
        [requestFields.errorType]: reason,
      }),
      errors.length,
    );
  }
  yield* Effect.annotateCurrentSpan({
    [fields.syncKind]: kind,
    [fields.syncFailureCount]: failures.length,
    [fields.syncRepeatCount]: repeats.length,
  });
});

const tryZero = <A extends QueryResponse | MutateResponse>(
  key: keyof typeof batchOperations,
  run: () => Promise<A>,
) => {
  const operation = batchOperations[key];

  return Effect.tryPromise({
    try: run,
    catch: (cause) => new SyncError({ operation, cause }),
  }).pipe(
    observeOperation[key],
    Effect.tapError(() => recordBatchFailure(operation, "internal")),
    Effect.tap((body) => recordSync(operation, body)),
  );
};

const decodeQueryBatch = Schema.decodeUnknownSync(
  Schema.Tuple([Schema.Literal("transform"), Schema.Array(RequestedQuery)]),
);

export const queryBatch = Effect.fn(operations.query)(function* (
  request: globalThis.Request,
  userID: UserId,
) {
  const members = yield* MemberAccess;
  const access = yield* members.load(userID);
  const ctx: ServerSyncContext = { location: "server", userID, access };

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
      userID,
    });

    return "queries" in response
      ? { ...response, queries: [...response.queries, ...refused] }
      : response;
  });
});

export const mutateBatch = Effect.fn(operations.mutate)(function* (
  request: globalThis.Request,
  userID: UserId,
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
        const response = await transact((tx, mutatorName, args) =>
          runMutation(
            telemetry.observe(runMutationWithFreshAccess(tx, { userID, name: mutatorName, args })),
          ),
        );
        await runMutation(telemetry.checkResult(response.result));

        return response;
      },
      request,
      userID,
    }),
  );
});

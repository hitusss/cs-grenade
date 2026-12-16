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
import { Effect, Metric, Schema } from "effect";

import { Database } from "@cs-grenade/db";
import { requestFields } from "@cs-grenade/observability";
import { operationField } from "@cs-grenade/observability/dependency";
import { outcomeField } from "@cs-grenade/observability/outcome";
import {
  queries,
  runMutationWithFreshAccess,
  schema,
  type ServerSyncContext,
} from "@cs-grenade/sync";

import { MemberAccess } from "@/features/access/member-access";
import { observeOperation } from "@/operation-telemetry";
import { fields, messages, metrics, operations } from "@/telemetry-names";

export class SyncError extends Schema.TaggedError<SyncError, { readonly brand: unique symbol }>()(
  "SyncError",
  {
    operation: Schema.String,
    cause: Schema.Defect(),
  },
) {}

const syncFailures = Metric.counter(metrics.syncFailures, { incremental: true });

const syncOperations = Metric.counter(metrics.syncOperations, { incremental: true });
const batchFailures = Metric.counter(metrics.syncBatchFailures, { incremental: true });
type SyncOperation = typeof operations.query | typeof operations.mutate;

const recordBatchFailure = Effect.fnUntraced(function* (operation: SyncOperation, reason: string) {
  const attributes = { [operationField]: operation, [requestFields.errorType]: reason };
  yield* Metric.update(Metric.withAttributes(batchFailures, attributes), 1);
  yield* Effect.annotateCurrentSpan({ ...attributes, [outcomeField]: "failure" });
  if (reason === "database" || reason === "internal" || reason === "timeout") {
    yield* Effect.logError(messages.syncFailed).pipe(Effect.annotateLogs(attributes));
  }
});

const recordSync = Effect.fnUntraced(function* (
  operation: SyncOperation,
  body: QueryResponse | MutateResponse,
) {
  if ("reason" in body) return yield* recordBatchFailure(operation, body.reason);
  if ("error" in body) return yield* recordBatchFailure(operation, body.error);
  if (Array.isArray(body) && body[0] === "transformFailed")
    return yield* recordBatchFailure(operation, body[1].reason);
  const results =
    "queries" in body
      ? body.queries
      : "mutations" in body
        ? body.mutations.map(({ result }) => result)
        : body[1];
  const kind = "mutations" in body ? "MutateResponse" : "QueryResponse";
  const counts = new Map<string, number>();
  let failures = 0;
  for (const result of results) {
    if (!("error" in result)) continue;
    counts.set(result.error, (counts.get(result.error) ?? 0) + 1);
    failures++;
  }
  yield* Metric.update(
    Metric.withAttributes(syncOperations, { [fields.syncKind]: kind }),
    results.length,
  );
  for (const [reason, count] of counts) {
    yield* Metric.update(
      Metric.withAttributes(syncFailures, {
        [fields.syncKind]: kind,
        [requestFields.errorType]: reason,
      }),
      count,
    );
  }
  yield* Effect.annotateCurrentSpan({
    [fields.syncKind]: kind,
    [fields.syncFailureCount]: failures,
  });
});

const tryZero = <A extends QueryResponse | MutateResponse>(
  operation: SyncOperation,
  run: () => Promise<A>,
) =>
  Effect.tryPromise({ try: run, catch: (cause) => new SyncError({ operation, cause }) }).pipe(
    observeOperation(operation),
    Effect.tapError(() => recordBatchFailure(operation, "internal")),
    Effect.tap((body) => recordSync(operation, body)),
  );

export const queryBatch = Effect.fn(operations.query)(function* (request: Request, userID: UserId) {
  const access = yield* (yield* MemberAccess).load(userID);
  const ctx: ServerSyncContext = { location: "server", userID, access };
  return yield* tryZero(operations.query, () =>
    handleQueryRequest({
      handler: (name, args) => {
        const query: AnyCustomQuery = mustGetQuery(queries, name);
        return query.fn({ args, ctx });
      },
      schema,
      logLevel: "error",
      request,
      userID,
    }),
  );
});

export const mutateBatch = Effect.fn(operations.mutate)(function* (
  request: Request,
  userID: UserId,
) {
  const database = yield* Database;
  const context = yield* Effect.context<never>();
  const runFork = Effect.runForkWith(context);
  const runMutation = Effect.runPromiseWith(context);
  return yield* tryZero(operations.mutate, () =>
    handleMutateRequest({
      dbProvider: zeroDrizzle(schema, database),
      logLevel: "error",
      logSink: { log: () => runFork(Effect.logError(messages.mutationError)) },
      handler: (transact) =>
        transact((tx, name, args) =>
          runMutation(runMutationWithFreshAccess(tx, userID, name, args)),
        ),
      request,
      userID,
    }),
  );
});

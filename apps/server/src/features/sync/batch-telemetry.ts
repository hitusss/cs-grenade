import type { MutateResponse, QueryResponse } from "@rocicorp/zero/server";
import type { batchOperations } from "./telemetry-names.ts";

import { Array, Effect, Metric, pipe, Predicate, Record } from "effect";

import { requestFields } from "@cs-grenade/observability";
import { operationField } from "@cs-grenade/observability/dependency";
import { outcomeField } from "@cs-grenade/observability/outcome";

import { fields, messages, metrics } from "./telemetry-names.ts";

const syncFailures = Metric.counter(metrics.syncFailures, { incremental: true });
const syncRepeats = Metric.counter(metrics.syncRepeats, { incremental: true });

const processedOperations = Metric.counter(metrics.syncOperations, { incremental: true });
const batchFailures = Metric.counter(metrics.syncBatchFailures, { incremental: true });

type BatchOperation = (typeof batchOperations)[keyof typeof batchOperations];

interface BatchFailure {
  readonly reason: string;
  readonly details?: Readonly<globalThis.Record<string, string>>;
}

const messagesForBatchFailure = {
  database: messages.syncDatabaseFailed,
  timeout: messages.syncTimedOut,
  internal: messages.syncFailed,
} as const;

export const recordBatchFailure = Effect.fnUntraced(function* (
  operation: BatchOperation,
  { reason, details = {} }: BatchFailure,
) {
  const attributes = { [operationField]: operation, [requestFields.errorType]: reason };
  yield* Metric.update(Metric.withAttributes(batchFailures, attributes), 1);
  yield* Effect.annotateCurrentSpan({ ...attributes, ...details, [outcomeField]: "failure" });
  if (reason === "database" || reason === "internal" || reason === "timeout") {
    yield* Effect.annotateLogs(Effect.logError(messagesForBatchFailure[reason]), {
      ...attributes,
      ...details,
    });
  }
});

const isRepeat = (reason: string) => reason === "alreadyProcessed";

export const recordBatch = Effect.fnUntraced(function* (
  operation: BatchOperation,
  body: QueryResponse | MutateResponse,
) {
  if ("reason" in body) {
    return yield* recordBatchFailure(operation, { reason: body.reason });
  }

  if ("error" in body) {
    return yield* recordBatchFailure(operation, { reason: body.error });
  }

  if (globalThis.Array.isArray(body) && body[0] === "transformFailed") {
    return yield* recordBatchFailure(operation, { reason: body[1].reason });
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
  const failuresByReason = Array.groupBy(failures, (reason): string => reason);

  yield* Metric.update(
    Metric.withAttributes(processedOperations, { [fields.syncKind]: kind }),
    results.length,
  );
  if (Array.isArrayNonEmpty(repeats)) {
    yield* Metric.update(
      Metric.withAttributes(syncRepeats, { [fields.syncKind]: kind }),
      repeats.length,
    );
  }
  for (const [reason, errors] of Record.toEntries(failuresByReason)) {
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

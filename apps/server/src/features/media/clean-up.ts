import type { MediaId } from "@cs-grenade/contracts/media";
import type { MediaStoreError } from "./media-store.ts";

import { Clock, Duration, Effect, Exit, Layer, Metric, Result, Schedule } from "effect";

import { Database } from "@cs-grenade/db";
import { requestFields } from "@cs-grenade/observability";
import { outcomeField, outcomeOf } from "@cs-grenade/observability/outcome";

import { telemetry } from "@/observability";
import { fields, messages, metrics, operations } from "@/telemetry-names";
import { MediaRecords } from "./media-records.ts";
import { isTransientMediaStoreError, MediaStore, mediaKey } from "./media-store.ts";

export const unusedMediaKeptFor = Duration.days(1);

const batchSize = 500;
const deletedMedia = Metric.counter(metrics.deleted, { incremental: true });

const retries = Metric.counter(metrics.deletionRetries, { incremental: true });
const deferred = Metric.counter(metrics.deferredDeletions, { incremental: true });

const transientDeletionRetry = Schedule.exponential("100 millis").pipe(
  Schedule.setInputType<MediaStoreError>(),
  Schedule.while(({ input, attempt }) => isTransientMediaStoreError(input) && attempt <= 3),
  Schedule.tap(() => Metric.update(retries, 1)),
);

const deletePage = Effect.fn(operations.deletePage)(function* (page: ReadonlyArray<MediaId>) {
  const records = yield* MediaRecords;
  const store = yield* MediaStore;
  const batches = [page];
  let splitsLeft = Math.ceil(Math.log2(page.length));
  let failure: MediaStoreError | undefined;
  let deleted = 0;
  for (const ids of batches) {
    const result = yield* store
      .delete(ids.map(mediaKey))
      .pipe(Effect.retry(transientDeletionRetry), Effect.result);
    if (Result.isFailure(result)) {
      if (isTransientMediaStoreError(result.failure)) return yield* result.failure;
      if (ids.length > 1 && splitsLeft > 0) {
        splitsLeft--;
        const middle = Math.floor(ids.length / 2);
        batches.push(ids.slice(0, middle), ids.slice(middle));
      } else {
        failure ??= result.failure;
        yield* Metric.update(deferred, ids.length);
      }
      continue;
    }
    const acknowledged = yield* records.acknowledgeDeletion(ids);
    yield* Metric.update(deletedMedia, acknowledged);
    deleted += acknowledged;
  }
  return { deleted, failure };
});

export const cleanUpUnusedMedia = Effect.fn(operations.cleanup)(function* () {
  const records = yield* MediaRecords;
  const before = new Date((yield* Clock.currentTimeMillis) - Duration.toMillis(unusedMediaKeptFor));
  let deleted = 0;
  let failure: MediaStoreError | undefined;
  for (const phase of ["replay", "enqueue"]) {
    let after: MediaId | undefined;
    while (true) {
      const ids: ReadonlyArray<MediaId> = yield* phase === "replay"
        ? records.pendingDeletions(after, batchSize)
        : records.forgetUnused(before, batchSize);
      if (ids.length === 0) break;
      const result = yield* deletePage(ids);
      deleted += result.deleted;
      failure ??= result.failure;
      if (ids.length < batchSize) break;
      after = ids.at(-1);
    }
  }
  if (failure) return yield* failure;
  yield* Effect.logInfo(messages.cleanedUp).pipe(
    Effect.annotateLogs({ [fields.deletedCount]: deleted }),
  );
  return deleted;
});

const cleanupRuns = Metric.counter(metrics.cleanupRuns, { incremental: true });

export const scheduledCleanup = cleanUpUnusedMedia().pipe(
  Effect.provide(MediaRecords.layer.pipe(Layer.provide(Database.layer))),
  Effect.onExit((exit) =>
    Effect.gen(function* () {
      yield* Metric.update(
        Metric.withAttributes(cleanupRuns, { [outcomeField]: outcomeOf(exit) }),
        1,
      );
      if (Exit.isFailure(exit)) {
        yield* Effect.logError(messages.cleanupFailed).pipe(
          Effect.annotateLogs({ [requestFields.errorType]: telemetry.errorType(exit.cause) }),
        );
      }
    }),
  ),
  Effect.withSpan(operations.scheduledCleanup, { kind: "consumer" }),
);

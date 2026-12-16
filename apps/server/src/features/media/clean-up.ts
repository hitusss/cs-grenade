import { Clock, Duration, Effect, Exit, Layer, Metric, Schedule } from "effect";

import { Database } from "@cs-grenade/db";
import { requestFields } from "@cs-grenade/observability";

import { telemetry } from "@/observability";
import { fields, messages, metrics, operations } from "@/telemetry-names";
import { MediaRecords } from "./media-records.ts";
import { isTransientMediaStoreError, MediaStore, mediaKey } from "./media-store.ts";

export const unusedMediaKeptFor = Duration.days(1);

const batchSize = 500;
const deletedMedia = Metric.counter(metrics.deleted, { incremental: true });

export const cleanUpUnusedMedia = Effect.fn(operations.cleanup)(function* () {
  const records = yield* MediaRecords;
  const store = yield* MediaStore;
  const before = new Date((yield* Clock.currentTimeMillis) - Duration.toMillis(unusedMediaKeptFor));
  let deleted = 0;
  while (true) {
    const ids = yield* records.forgetUnused(before, batchSize);
    if (ids.length === 0) break;
    yield* store.delete(ids.map(mediaKey)).pipe(
      Effect.retry({
        while: isTransientMediaStoreError,
        schedule: Schedule.exponential("100 millis"),
        times: 3,
      }),
    );
    const acknowledged = yield* records.acknowledgeDeletion(ids);
    yield* Metric.update(deletedMedia, acknowledged);
    deleted += acknowledged;
    if (ids.length < batchSize) break;
  }
  yield* Effect.logInfo(messages.cleanedUp).pipe(
    Effect.annotateLogs({ [fields.deleted]: deleted }),
  );
  return deleted;
});

const cleanupRuns = Metric.counter(metrics.cleanupRuns, { incremental: true });

export const scheduledCleanup = cleanUpUnusedMedia().pipe(
  Effect.provide(MediaRecords.layer.pipe(Layer.provide(Database.layer))),
  Effect.onExit((exit) =>
    Effect.gen(function* () {
      const outcome = Exit.isSuccess(exit) ? "success" : "failure";
      yield* Metric.update(Metric.withAttributes(cleanupRuns, { [fields.outcome]: outcome }), 1);
      if (Exit.isFailure(exit)) {
        yield* Effect.logError(messages.cleanupFailed).pipe(
          Effect.annotateLogs({ [requestFields.errorType]: telemetry.errorType(exit.cause) }),
        );
      }
    }),
  ),
  Effect.withSpan(operations.scheduledCleanup, { kind: "consumer" }),
);

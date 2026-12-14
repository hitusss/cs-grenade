import * as Clock from "effect/Clock";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Layer from "effect/Layer";
import * as Metric from "effect/Metric";

import { Database } from "@cs-grenade/db";
import { requestFields } from "@cs-grenade/observability";

import { telemetry } from "../../observability.ts";
import { fields, messages, metrics, operations } from "../../telemetry-names.ts";
import { MediaRecords } from "./media-records.ts";
import { MediaStore, mediaKey } from "./media-store.ts";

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
    yield* store.delete(ids.map(mediaKey));
    deleted += ids.length;
    if (ids.length < batchSize) break;
  }
  yield* Metric.update(deletedMedia, deleted);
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

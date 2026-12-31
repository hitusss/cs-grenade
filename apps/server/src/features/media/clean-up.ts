import type { MediaId } from "@cs-grenade/contracts/media";
import type { MediaStoreError } from "./media-store.ts";

import { Array, DateTime, Duration, Effect, Metric, Option, pipe, Schedule } from "effect";

import { MediaRecords } from "./media-records.ts";
import { isTransientMediaStoreError, MediaStore, mediaKeyOf } from "./media-store.ts";
import { fields, messages, metrics, operations } from "./telemetry-names.ts";

export const unusedMediaKeptFor = Duration.days(1);

// R2 deletes at most 1,000 keys per call.
// https://developers.cloudflare.com/r2/api/workers/workers-api-reference/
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
  let failure = Option.none<MediaStoreError>();
  let deleted = 0;

  for (const ids of batches) {
    const keys = Array.map(ids, mediaKeyOf);
    const deferredFailure = yield* store.delete(keys).pipe(
      Effect.retry(transientDeletionRetry),
      Effect.as(Option.none<MediaStoreError>()),
      Effect.catchTag("MediaStoreError", (error) =>
        isTransientMediaStoreError(error) ? Effect.fail(error) : Effect.succeedSome(error),
      ),
    );
    if (Option.isSome(deferredFailure)) {
      if (ids.length > 1 && splitsLeft > 0) {
        splitsLeft--;
        const middle = Math.floor(ids.length / 2);
        batches.push(...Array.splitAt(ids, middle));
      } else {
        failure = Option.orElse(failure, () => deferredFailure);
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
  const now = yield* DateTime.now;
  const before = pipe(now, DateTime.subtractDuration(unusedMediaKeptFor), DateTime.toDateUtc);
  let deleted = 0;
  let failure = Option.none<MediaStoreError>();

  for (const phase of ["replay", "enqueue"]) {
    let after = Option.none<MediaId>();
    while (true) {
      const nextPage =
        phase === "replay"
          ? records.pendingDeletions(after, batchSize)
          : records.forgetUnused(before, batchSize);
      const ids = yield* nextPage;
      if (Array.isReadonlyArrayEmpty(ids)) {
        break;
      }

      const result = yield* deletePage(ids);
      deleted += result.deleted;
      failure = Option.orElse(failure, () => result.failure);

      if (ids.length < batchSize) {
        break;
      }

      after = Array.last(ids);
    }
  }

  if (Option.isSome(failure)) {
    return yield* failure.value;
  }

  yield* Effect.annotateLogs(Effect.logInfo(messages.cleanedUp), {
    [fields.deletedCount]: deleted,
  });

  return deleted;
});

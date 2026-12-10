import * as Clock from "effect/Clock";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";

import { MediaRecords } from "./media-records.ts";
import { MediaStore, mediaKey } from "./media-store.ts";

/** How long an upload may stay unused, such as while its Member fills in the rest of a form. */
export const unusedMediaKeptFor = Duration.days(1);

const batchSize = 500;

/** Deletes media nothing has used for a day: abandoned uploads, replaced logos, deleted Radars. */
export const cleanUpUnusedMedia = Effect.fn("media.cleanUpUnused")(function* () {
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
  yield* Effect.logInfo("Cleaned up unused media", { deleted });
  return deleted;
});

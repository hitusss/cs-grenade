import type { MediaUse } from "../media/attach.ts";
import type { StoredGrenadeLineup } from "./stored-grenade-lineup.ts";

import { Effect, Option } from "effect";

import { operation } from "../database.ts";
import { detachMedia } from "../media/attach.ts";
import { deleteImage, loadImages } from "./images.ts";

export const deleteGrenadeLineupKeepingLandingSpot = Effect.fn(
  "GrenadeLineups.deleteKeepingLandingSpot",
)(function* (use: MediaUse, grenadeLineup: StoredGrenadeLineup) {
  const { tx, ctx } = use;
  const images = yield* loadImages(tx, grenadeLineup.id);

  // Zero's client store has no foreign keys, so Postgres' cascade to the images doesn't happen there:
  // @rocicorp/zero/out/zero-client/src/client/crud-impl.js
  if (ctx.location === "client") {
    for (const image of images) {
      yield* deleteImage(tx, image.mediaId);
    }
  }

  yield* operation("GrenadeLineups.deleteRow", () =>
    tx.mutate.grenadeLineup.delete({ id: grenadeLineup.id }),
  );

  for (const image of images) {
    yield* detachMedia(use, image.mediaId);
  }

  if (Option.isSome(grenadeLineup.videoMediaId)) {
    yield* detachMedia(use, grenadeLineup.videoMediaId.value);
  }
});

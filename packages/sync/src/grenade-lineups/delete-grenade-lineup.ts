import type { MediaUse } from "../media/attach.ts";
import type { StoredGrenadeLineup } from "./stored-grenade-lineup.ts";

import { Effect } from "effect";

import { operation } from "../database.ts";
import { detachMedia } from "../media/attach.ts";
import { syncOperation } from "../telemetry-names.ts";
import { deleteImage, loadImages } from "./images.ts";

export const deleteGrenadeLineupKeepingLandingSpot = Effect.fn(
  syncOperation("GrenadeLineups.deleteKeepingLandingSpot"),
)(function* (use: MediaUse, grenadeLineup: StoredGrenadeLineup) {
  const { tx, ctx } = use;
  const images = yield* loadImages(tx, grenadeLineup.id);

  // Postgres cascades to the images, but Zero's client store needs them deleted too.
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
  if (grenadeLineup.videoMediaId !== null) {
    yield* detachMedia(use, grenadeLineup.videoMediaId);
  }
});

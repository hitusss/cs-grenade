import type { GrenadeLineupId } from "@cs-grenade/contracts/grenade-lineups";
import type { Transaction } from "@rocicorp/zero";
import type { MediaUse } from "../media/attach.ts";
import type { SyncSchema } from "../schema.ts";

import { Array, Effect, Option, Schema } from "effect";

import { MediaId } from "@cs-grenade/contracts/media";

import { operation, query } from "../database.ts";
import { attachMedia, detachMedia } from "../media/attach.ts";
import { zql } from "../schema.ts";
import { syncOperation } from "../telemetry-names.ts";

const StoredImage = Schema.Struct({ mediaId: MediaId, sortOrder: Schema.Int });

export const loadImages = (tx: Transaction<SyncSchema>, grenadeLineupId: GrenadeLineupId) =>
  query("GrenadeLineups.images", {
    schema: Schema.Array(StoredImage),
    run: () => tx.run(zql.grenadeLineupImage.where("grenadeLineupId", grenadeLineupId)),
  });

export const deleteImage = (tx: Transaction<SyncSchema>, mediaId: MediaId) =>
  operation("GrenadeLineups.deleteImage", () => tx.mutate.grenadeLineupImage.delete({ mediaId }));

export const saveImages = Effect.fn(syncOperation("GrenadeLineups.saveImages"))(function* (
  use: MediaUse,
  {
    grenadeLineupId,
    mediaIds,
  }: { readonly grenadeLineupId: GrenadeLineupId; readonly mediaIds: ReadonlyArray<MediaId> },
) {
  const { tx } = use;
  const current = yield* loadImages(tx, grenadeLineupId);

  for (const image of current) {
    if (!Array.contains(mediaIds, image.mediaId)) {
      yield* deleteImage(tx, image.mediaId);
      yield* detachMedia(use, image.mediaId);
    }
  }

  for (const [nextSortOrder, mediaId] of mediaIds.entries()) {
    const existingImage = Array.findFirst(current, (image) => image.mediaId === mediaId);
    if (Option.isNone(existingImage)) {
      yield* attachMedia(use, { mediaId, kind: "grenadeLineupImage" });
      yield* operation("GrenadeLineups.insertImage", () =>
        tx.mutate.grenadeLineupImage.insert({ mediaId, grenadeLineupId, sortOrder: nextSortOrder }),
      );
    } else if (existingImage.value.sortOrder !== nextSortOrder) {
      yield* operation("GrenadeLineups.updateImage", () =>
        tx.mutate.grenadeLineupImage.update({ mediaId, sortOrder: nextSortOrder }),
      );
    }
  }
});

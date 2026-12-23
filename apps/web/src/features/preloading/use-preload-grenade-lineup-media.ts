import type { MediaId } from "@cs-grenade/contracts/media";

import { Array, Option, pipe } from "effect";
import { useEffect } from "react";

import { preloadImage, preloadVideos } from "@/features/media/preload-media";
import { savesData } from "@/features/media/save-data";

export function usePreloadGrenadeLineupMedia(
  grenadeLineups:
    | ReadonlyArray<{
        readonly images: ReadonlyArray<{ readonly mediaId: MediaId }>;
        readonly videoMediaId: MediaId | null;
      }>
    | undefined,
) {
  useEffect(() => {
    if (grenadeLineups === undefined || savesData()) {
      return;
    }

    const firstImages = Array.flatMap(grenadeLineups, ({ images }) => Array.take(images, 1));
    for (const { mediaId } of firstImages) {
      preloadImage(mediaId, "auto");
    }

    const otherImages = Array.flatMap(grenadeLineups, ({ images }) => Array.drop(images, 1));
    for (const { mediaId } of otherImages) {
      preloadImage(mediaId);
    }

    const videoIds = pipe(
      grenadeLineups,
      Array.map(({ videoMediaId }) => Option.fromNullishOr(videoMediaId)),
      Array.getSomes,
    );

    return preloadVideos(videoIds);
  }, [grenadeLineups]);
}

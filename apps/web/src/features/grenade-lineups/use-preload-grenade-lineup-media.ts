import type { MediaId } from "@cs-grenade/contracts/media";

import { useEffect } from "react";

import { preloadImage, preloadVideo, savesData } from "@/features/media/preload-media";

export function usePreloadGrenadeLineupMedia(
  grenadeLineups:
    | ReadonlyArray<{
        readonly images: ReadonlyArray<{ readonly mediaId: MediaId }>;
        readonly videoMediaId: MediaId | null;
      }>
    | undefined,
) {
  useEffect(() => {
    if (grenadeLineups === undefined || savesData()) return;
    const imageIds = grenadeLineups.map(({ images }) => images.map((image) => image.mediaId));
    for (const [first] of imageIds) if (first !== undefined) preloadImage(first, "auto");
    for (const [, ...rest] of imageIds) for (const id of rest) preloadImage(id);
    for (const { videoMediaId } of grenadeLineups)
      if (videoMediaId !== null) preloadVideo(videoMediaId);
  }, [grenadeLineups]);
}

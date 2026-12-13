import type { MediaId } from "@cs-grenade/contracts/media";

import { useEffect } from "react";

import { preloadImage, savesData } from "@/features/media/preload-image";

export function usePreloadGrenadeLineupImages(
  grenadeLineups:
    | ReadonlyArray<{ readonly images: ReadonlyArray<{ readonly mediaId: MediaId }> }>
    | undefined,
) {
  useEffect(() => {
    if (grenadeLineups === undefined || savesData()) return;
    const imageIds = grenadeLineups.map(({ images }) => images.map((image) => image.mediaId));
    for (const [first] of imageIds) if (first !== undefined) preloadImage(first, "auto");
    for (const [, ...rest] of imageIds) for (const id of rest) preloadImage(id);
  }, [grenadeLineups]);
}

import type { MediaId } from "@cs-grenade/contracts/media";

import { useEffect } from "react";

import { preloadMarkdownView } from "@/components/markdown/markdown";
import { preloadImage, preloadVideo } from "@/features/media/preload-media";
import { savesData } from "@/features/media/save-data";

export function usePreloadGrenadeLineupMedia(
  grenadeLineups:
    | ReadonlyArray<{
        readonly description: string | null;
        readonly images: ReadonlyArray<{ readonly mediaId: MediaId }>;
        readonly videoMediaId: MediaId | null;
      }>
    | undefined,
) {
  useEffect(() => {
    if (grenadeLineups === undefined || savesData()) return;
    if (grenadeLineups.some(({ description }) => description)) void preloadMarkdownView();
    const imageIds = grenadeLineups.map(({ images }) => images.map((image) => image.mediaId));
    for (const [first] of imageIds) if (first !== undefined) preloadImage(first, "auto");
    for (const [, ...rest] of imageIds) for (const id of rest) preloadImage(id);
    for (const { videoMediaId } of grenadeLineups)
      if (videoMediaId !== null) preloadVideo(videoMediaId);
  }, [grenadeLineups]);
}

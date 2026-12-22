import type { MediaId } from "@cs-grenade/contracts/media";

import { Array } from "effect";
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
    if (grenadeLineups === undefined || savesData()) {
      return;
    }

    if (Array.some(grenadeLineups, ({ description }) => globalThis.Boolean(description))) {
      void preloadMarkdownView();
    }

    const firstImages = Array.flatMap(grenadeLineups, ({ images }) => Array.take(images, 1));
    for (const { mediaId } of firstImages) {
      preloadImage(mediaId, "auto");
    }

    const otherImages = Array.flatMap(grenadeLineups, ({ images }) => Array.drop(images, 1));
    for (const { mediaId } of otherImages) {
      preloadImage(mediaId);
    }

    for (const { videoMediaId } of grenadeLineups) {
      if (videoMediaId !== null) {
        preloadVideo(videoMediaId);
      }
    }
  }, [grenadeLineups]);
}

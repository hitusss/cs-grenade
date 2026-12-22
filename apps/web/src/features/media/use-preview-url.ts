import { useEffect, useState } from "react";

import { mediaUrl } from "@cs-grenade/contracts/media";

import { MediaChoice } from "./media-choice";

export function usePreviewUrl(choice: MediaChoice, mimeType: string): string | undefined {
  const bytes = MediaChoice.guards.Picked(choice) ? choice.bytes : undefined;
  const [objectUrl, setObjectUrl] = useState<string>();
  useEffect(() => {
    if (bytes === undefined) {
      return;
    }

    // Schema types the bytes as backed by any `ArrayBufferLike`, which `Blob` won't take.
    const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: mimeType }));
    setObjectUrl(url);

    return () => {
      URL.revokeObjectURL(url);
      setObjectUrl(undefined);
    };
  }, [bytes, mimeType]);

  return MediaChoice.guards.Stored(choice) ? mediaUrl(choice.mediaId) : objectUrl;
}

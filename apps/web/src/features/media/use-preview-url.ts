import { Option } from "effect";
import { useEffect, useState } from "react";

import { mediaUrlOf } from "@cs-grenade/contracts/media";

import { MediaChoice } from "./media-choice";

export function usePreviewUrl(choice: MediaChoice, mimeType: string): Option.Option<string> {
  const bytes = MediaChoice.guards.Picked(choice) ? choice.bytes : undefined;
  const [objectUrl, setObjectUrl] = useState(Option.none<string>());
  useEffect(() => {
    if (bytes === undefined) {
      return;
    }

    // Schema types the bytes as backed by any `ArrayBufferLike`, which `Blob` won't take.
    const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: mimeType }));
    setObjectUrl(Option.some(url));

    return () => {
      URL.revokeObjectURL(url);
      setObjectUrl(Option.none());
    };
  }, [bytes, mimeType]);

  return MediaChoice.guards.Stored(choice) ? Option.some(mediaUrlOf(choice.mediaId)) : objectUrl;
}

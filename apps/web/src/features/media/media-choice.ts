import type { MediaKind } from "@cs-grenade/contracts/media";

import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { useEffect, useState } from "react";

import { MediaId, mediaUrl } from "@cs-grenade/contracts/media";

import { uploadMedia } from "./upload-media";

const StoredMedia = Schema.TaggedStruct("Stored", { mediaId: MediaId });

const PickedMedia = Schema.TaggedStruct("Picked", {
  key: Schema.String,
  bytes: Schema.Uint8Array,
});

export const MediaChoice = Schema.Union([StoredMedia, PickedMedia]);
export type MediaChoice = typeof MediaChoice.Type;

export const picked = (bytes: Uint8Array): MediaChoice => ({
  _tag: "Picked",
  key: crypto.randomUUID(),
  bytes,
});

export const keyOf = (choice: MediaChoice): string =>
  choice._tag === "Stored" ? choice.mediaId : choice.key;

export const mediaIdOf = (choice: MediaChoice, kind: MediaKind) =>
  choice._tag === "Stored" ? Effect.succeed(choice.mediaId) : uploadMedia(kind, choice.bytes);

export function usePreviewUrl(choice: MediaChoice, type: string): string | undefined {
  const bytes = choice._tag === "Picked" ? choice.bytes : undefined;
  const [objectUrl, setObjectUrl] = useState<string>();
  useEffect(() => {
    if (bytes === undefined) return;
    // Schema types the bytes as backed by any `ArrayBufferLike`, which `Blob` won't take.
    const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type }));
    setObjectUrl(url);
    return () => {
      URL.revokeObjectURL(url);
      setObjectUrl(undefined);
    };
  }, [bytes, type]);
  return choice._tag === "Stored" ? mediaUrl(choice.mediaId) : objectUrl;
}

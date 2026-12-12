import type { MediaKind } from "@cs-grenade/contracts/media";

import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { useEffect, useState } from "react";

import { MediaId, mediaUrl } from "@cs-grenade/contracts/media";

import { uploadMedia } from "./upload-media";

/** An image or video already uploaded, kept as it is. */
const StoredMedia = Schema.TaggedStruct("Stored", { mediaId: MediaId });

/**
 * An image or video picked in a form and converted, uploaded on save. Its preview URL
 * isn't kept here: the preview creates and revokes it, so closing the form can't leak it.
 * `key` tells picks apart in lists, where the same file may be picked twice.
 */
const PickedMedia = Schema.TaggedStruct("Picked", {
  key: Schema.String,
  bytes: Schema.Uint8Array,
});

/** The media a form field holds: already uploaded, or picked to upload on save. */
export const MediaChoice = Schema.Union([StoredMedia, PickedMedia]);
export type MediaChoice = typeof MediaChoice.Type;

export const picked = (bytes: Uint8Array): MediaChoice => ({
  _tag: "Picked",
  key: crypto.randomUUID(),
  bytes,
});

/** Tells choices in a list apart, for React's `key`. */
export const keyOf = (choice: MediaChoice): string =>
  choice._tag === "Stored" ? choice.mediaId : choice.key;

/** The Media id of `choice`, uploading it first as `kind` if it was just picked. */
export const mediaIdOf = (choice: MediaChoice, kind: MediaKind) =>
  choice._tag === "Stored" ? Effect.succeed(choice.mediaId) : uploadMedia(kind, choice.bytes);

/**
 * The URL to show `choice` at. A picked file's object URL lives only as long as the
 * component showing it.
 */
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

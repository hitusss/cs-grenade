import type { MediaKind } from "@cs-grenade/contracts/media";

import * as Effect from "effect/Effect";

import { ApiClient } from "@/lib/api";
import { formatBytes } from "./convert-to-webp";

/** Uploads WebP bytes from `convertToWebp`, returning the new Media id. */
export const uploadMedia = Effect.fn("uploadMedia")(function* (kind: MediaKind, bytes: Uint8Array) {
  const api = yield* ApiClient;
  const { id } = yield* api.media.upload({ query: { kind }, payload: bytes });
  return id;
});

export type UploadError = Effect.Error<ReturnType<typeof uploadMedia>>;

export const uploadErrorMessage = (error: UploadError): string => {
  switch (error._tag) {
    case "SignInRequired":
      return "Your session ended. Sign in again to upload images.";
    case "UploadNotAllowed":
      return "You can't upload images, since you can't create or edit Maps.";
    case "MediaTooLarge":
      return `An image is larger than ${formatBytes(error.maxBytes)}.`;
    case "UnsupportedMediaType":
      return "An image wasn't converted to WebP. Pick it again.";
    default:
      return "Could not upload the images. Try again.";
  }
};

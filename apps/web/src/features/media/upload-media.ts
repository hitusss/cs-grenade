import type { MediaKind } from "@cs-grenade/contracts/media";

import * as Effect from "effect/Effect";

import { ApiClient } from "@/lib/api";
import { formatBytes } from "./format-bytes";

/** Uploads bytes from `convertToWebp` or `convertToMp4`, returning the new Media id. */
export const uploadMedia = Effect.fn("uploadMedia")(function* (kind: MediaKind, bytes: Uint8Array) {
  const api = yield* ApiClient;
  const { id } = yield* api.media.upload({ query: { kind }, payload: bytes });
  return id;
});

export type UploadError = Effect.Error<ReturnType<typeof uploadMedia>>;

export const uploadErrorMessage = (error: UploadError): string => {
  switch (error._tag) {
    case "SignInRequired":
      return "Your session ended. Sign in again to upload files.";
    case "UploadNotAllowed":
      return "You're no longer allowed to upload these files.";
    case "MediaTooLarge":
      return `A file is larger than ${formatBytes(error.maxBytes)}.`;
    case "UnsupportedMediaType":
      return "A file wasn't converted before uploading. Pick it again.";
    default:
      return "Could not upload the files. Try again.";
  }
};

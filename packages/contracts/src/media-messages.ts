import type { SignInRequired } from "./auth.ts";
import type {
  MediaKind,
  MediaTooLarge,
  StoredType,
  UnsupportedMediaType,
  UploadNotAllowed,
} from "./media.ts";

import { Array, Match, pipe } from "effect";

import { formatBytes } from "@cs-grenade/utils";

import { mediaKindRules, UnsupportedMediaReason } from "./media.ts";

export const mediaNames: globalThis.Record<MediaKind, string> = {
  mapLogo: "Map logo",
  radar: "Radar",
  grenadeLineupImage: "Grenade Lineup image",
  grenadeLineupVideo: "Grenade Lineup video",
};

const formatNames: globalThis.Record<StoredType, string> = {
  "image/webp": "WebP",
  "video/mp4": "MP4",
};

const acceptedFormats = (kind: MediaKind) =>
  pipe(
    mediaKindRules[kind].types,
    Array.map((type) => formatNames[type]),
    Array.join(" or "),
  );

const unsupportedMediaMessage = ({ reason }: UnsupportedMediaType) =>
  reason === undefined
    ? "Could not upload a file because its format isn't supported. Select the file again."
    : UnsupportedMediaReason.match(reason, {
        UnrecognizedMediaType: ({ kind }) =>
          `Could not upload the ${mediaNames[kind]} because its file isn't ${acceptedFormats(kind)}. Select the file again.`,
        MediaTypeNotAllowed: ({ kind, contentType }) =>
          `Could not upload the ${mediaNames[kind]} because its file is ${formatNames[contentType]} instead of ${acceptedFormats(kind)}. Select a different file.`,
      });

export type UploadRefusal =
  | SignInRequired
  | UploadNotAllowed
  | MediaTooLarge
  | UnsupportedMediaType;

export const uploadErrorMessage = (error: UploadRefusal): string =>
  Match.valueTags(error, {
    SignInRequired: () => "Your session ended. Sign in again to upload files.",
    UploadNotAllowed: () =>
      "You don't have permission to upload these files. Ask the Owner for access.",
    MediaTooLarge: ({ maxBytes }) =>
      `A file is larger than ${formatBytes(maxBytes)}. Choose a smaller file.`,
    UnsupportedMediaType: unsupportedMediaMessage,
  });

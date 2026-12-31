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

import { mediaKindRules, SvgProblem, UnsupportedMediaReason } from "./media.ts";

export const mediaNames: globalThis.Record<MediaKind, string> = {
  mapLogo: "Map logo",
  radar: "Radar",
  grenadeLineupImage: "Grenade Lineup image",
  grenadeLineupVideo: "Grenade Lineup video",
};

const formatNames: globalThis.Record<StoredType, string> = {
  "image/webp": "WebP",
  "image/svg+xml": "SVG",
  "video/mp4": "MP4",
};

const formatAcceptedTypes = (kind: MediaKind) =>
  pipe(
    mediaKindRules[kind].types,
    Array.map((type) => formatNames[type]),
    Array.join(" or "),
  );

const svgProblemReason = SvgProblem.match({
  NotUtf8: () => "it isn't UTF-8 text. Export it again as UTF-8.",
  NotWellFormed: () => "its file is damaged. Export it again.",
  NotSvg: () => "its contents aren't a standard SVG image. Export it again as an SVG.",
  HasDoctypeDeclarations: () =>
    "its doctype contains custom declarations. Export it as a plain SVG.",
  HasScript: () => "it contains scripts or embedded web content. Export it without them.",
  HasExternalLink: () =>
    "it links to something outside the file. Export it with its images embedded and no other links.",
  HasNoSize: () => "it has no fixed width and height. Export it with a size in pixels.",
});

export const svgProblemMessage = (problem: SvgProblem) =>
  `Could not use this SVG because ${svgProblemReason(problem)}`;

const unsupportedMediaMessage = ({ reason }: UnsupportedMediaType) =>
  UnsupportedMediaReason.match(reason, {
    ContentTypeNotAllowed: ({ kind }) =>
      `Could not upload the ${mediaNames[kind]} because the browser did not send it as a file. Reload the page and select the file again.`,
    UnrecognizedMediaType: ({ kind }) =>
      `Could not upload the ${mediaNames[kind]} because its file isn't ${formatAcceptedTypes(kind)}. Select the file again.`,
    MediaTypeNotAllowed: ({ kind, contentType }) =>
      `Could not upload the ${mediaNames[kind]} because its file is ${formatNames[contentType]} instead of ${formatAcceptedTypes(kind)}. Select a different file.`,
    UnusableSvg: ({ kind, problem }) =>
      `Could not upload the ${mediaNames[kind]} SVG because ${svgProblemReason(problem)}`,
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
      "You can't upload these files. Ask the Owner to review your Permissions.",
    MediaTooLarge: ({ maxBytes }) =>
      `A file is larger than ${formatBytes(maxBytes)}. Choose a smaller file.`,
    UnsupportedMediaType: unsupportedMediaMessage,
  });

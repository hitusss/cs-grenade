import type { Permission } from "./access.ts";

import { Array, Option, pipe, Schema } from "effect";
import { HttpApiEndpoint, HttpApiError, HttpApiGroup, HttpApiSchema } from "effect/http-api";

import { SignInRequired } from "./auth.ts";

export const MediaId = Schema.String.pipe(Schema.check(Schema.isUUID(4)), Schema.brand("MediaId"));
export type MediaId = typeof MediaId.Type;

export const mediaUrl = (id: MediaId): string => `/api/media/${id}`;

const mebibyte = 1024 * 1024;

export const storedTypes = ["image/webp", "image/svg+xml", "video/mp4"] as const;
const StoredType = Schema.Literals(storedTypes);
export type StoredType = typeof StoredType.Type;

export interface MediaKindRules {
  readonly types: ReadonlyArray<StoredType>;
  readonly maxBytes: number;
  readonly upload: ReadonlyArray<Permission>;
  readonly read: Permission;
}

export const mediaKinds = ["mapLogo", "radar", "grenadeLineupImage", "grenadeLineupVideo"] as const;
export const MediaKind = Schema.Literals(mediaKinds);
export type MediaKind = typeof MediaKind.Type;

export const mediaKindRules: globalThis.Record<MediaKind, MediaKindRules> = {
  mapLogo: {
    types: ["image/webp"],
    maxBytes: 1 * mebibyte,
    upload: ["map.create", "map.update"],
    read: "map.read",
  },
  radar: {
    types: ["image/webp", "image/svg+xml"],
    maxBytes: 10 * mebibyte,
    upload: ["map.create", "map.update"],
    read: "map.read",
  },
  grenadeLineupImage: {
    types: ["image/webp"],
    maxBytes: 2 * mebibyte,
    upload: ["grenadeLineup.create", "grenadeLineup.update"],
    read: "grenadeLineup.read",
  },
  grenadeLineupVideo: {
    types: ["video/mp4"],
    maxBytes: 50 * mebibyte,
    upload: ["grenadeLineup.create", "grenadeLineup.update"],
    read: "grenadeLineup.read",
  },
};

export const imageTypes = ["image/jpeg", "image/png", "image/webp"] as const;
export type ImageType = (typeof imageTypes)[number];

export const videoTypes = ["video/mp4"] as const;
export type VideoType = (typeof videoTypes)[number];

const signatures: ReadonlyArray<{
  readonly type: ImageType | VideoType;
  readonly bytes: ReadonlyArray<{ readonly at: number; readonly is: ReadonlyArray<number> }>;
}> = [
  { type: "image/png", bytes: [{ at: 0, is: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] }] },
  { type: "image/jpeg", bytes: [{ at: 0, is: [0xff, 0xd8, 0xff] }] },
  {
    type: "image/webp",
    bytes: [
      { at: 0, is: [0x52, 0x49, 0x46, 0x46] },
      { at: 8, is: [0x57, 0x45, 0x42, 0x50] },
    ],
  },
  // An ISO base media file starts with its `ftyp` box.
  { type: "video/mp4", bytes: [{ at: 4, is: [0x66, 0x74, 0x79, 0x70] }] },
];

const isImageType = Schema.is(Schema.Literals(imageTypes));

const isVideoType = Schema.is(Schema.Literals(videoTypes));

const isStoredType = Schema.is(StoredType);

const typeOf = (bytes: Uint8Array): Option.Option<ImageType | VideoType> =>
  pipe(
    signatures,
    Array.findFirst((signature) =>
      Array.every(signature.bytes, ({ at, is }) =>
        Array.every(is, (byte, index) => bytes[at + index] === byte),
      ),
    ),
    Option.map((signature) => signature.type),
  );

export const imageTypeOf = (bytes: Uint8Array): Option.Option<ImageType> =>
  pipe(bytes, typeOf, Option.filter(isImageType));

export const videoTypeOf = (bytes: Uint8Array): Option.Option<VideoType> =>
  pipe(bytes, typeOf, Option.filter(isVideoType));

export const svgHeaderBytes = 4096;

const svgStart = /^\s*<(?:svg[\s:/>]|[?!][\s\S]*<svg[\s:/>])/;

export const isSvg = (bytes: Uint8Array): boolean =>
  svgStart.test(new TextDecoder().decode(bytes.subarray(0, svgHeaderBytes)));

export const storedTypeOf = (bytes: Uint8Array): Option.Option<StoredType> =>
  pipe(
    typeOf(bytes),
    Option.filter(isStoredType),
    Option.orElse(() => (isSvg(bytes) ? Option.some("image/svg+xml" as const) : Option.none())),
  );

export const UploadedMedia = Schema.Struct({ id: MediaId });
export type UploadedMedia = typeof UploadedMedia.Type;

export class UploadNotAllowed extends Schema.TaggedError<
  UploadNotAllowed,
  { readonly brand: unique symbol }
>()("UploadNotAllowed", {}, { httpApiStatus: 403 }) {}

export class MediaTooLarge extends Schema.TaggedError<
  MediaTooLarge,
  { readonly brand: unique symbol }
>()("MediaTooLarge", { maxBytes: Schema.Finite }, { httpApiStatus: 413 }) {}

export const SvgProblem = Schema.TaggedUnion({
  NotUtf8: {},
  NotWellFormed: {},
  NotSvg: {},
  HasDoctypeDeclarations: {},
  HasScript: {},
  HasExternalLink: {},
  HasNoSize: {},
});
export type SvgProblem = typeof SvgProblem.Type;

export const UnsupportedMediaReason = Schema.TaggedUnion({
  UnrecognizedMediaType: { kind: MediaKind },
  MediaTypeNotAllowed: { kind: MediaKind, contentType: StoredType },
  UnusableSvg: { kind: MediaKind, problem: SvgProblem },
});

export class UnsupportedMediaType extends Schema.TaggedError<
  UnsupportedMediaType,
  { readonly brand: unique symbol }
>()(
  "UnsupportedMediaType",
  { reason: Schema.optionalKey(UnsupportedMediaReason) },
  { httpApiStatus: 415 },
) {}

export class MediaNotFound extends Schema.TaggedError<
  MediaNotFound,
  { readonly brand: unique symbol }
>()("MediaNotFound", {}, { httpApiStatus: 404 }) {}

const Bytes = Schema.Uint8Array.pipe(HttpApiSchema.asUint8Array());

export const Media = HttpApiGroup.make("media")
  .add(
    HttpApiEndpoint.post("upload", "/media", {
      query: { kind: MediaKind },
      payload: Bytes,
      success: UploadedMedia,
      error: [
        SignInRequired,
        UploadNotAllowed,
        MediaTooLarge,
        UnsupportedMediaType,
        HttpApiError.ServiceUnavailableNoContent,
      ],
    }),
  )
  .add(
    HttpApiEndpoint.get("download", "/media/:mediaId", {
      params: { mediaId: Schema.String },
      success: Bytes,
      error: [SignInRequired, MediaNotFound, HttpApiError.ServiceUnavailableNoContent],
    }),
  );

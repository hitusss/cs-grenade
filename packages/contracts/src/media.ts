import type { Permission } from "./access.ts";

import * as HttpApiEndpoint from "effect/http-api/HttpApiEndpoint";
import * as HttpApiGroup from "effect/http-api/HttpApiGroup";
import * as HttpApiSchema from "effect/http-api/HttpApiSchema";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

/** Uploaded media, such as a Map's logo or a Radar, are stored under a random UUID. */
export const MediaId = Schema.String.check(Schema.isUUID(4));
export type MediaId = typeof MediaId.Type;

export const mediaUrl = (id: MediaId): string => `/api/media/${id}`;

const mebibyte = 1024 * 1024;

/**
 * File types the server stores. The browser converts images to WebP, and videos to MP4
 * with H.264 video and AAC audio, first.
 */
export const storedTypes = ["image/webp", "video/mp4"] as const;
export type StoredType = (typeof storedTypes)[number];

/**
 * What one kind of media is for, and who may upload and see it. A feature that lets
 * Members add media declares a kind here; the media endpoints only follow these rules.
 */
export interface MediaKindRules {
  /** File types accepted, read from the file's first bytes. */
  readonly types: ReadonlyArray<StoredType>;
  readonly maxBytes: number;
  /** Uploading needs any one of these. */
  readonly upload: ReadonlyArray<Permission>;
  /** Seeing media once it's used needs this. Until then, only its uploader sees it. */
  readonly read: Permission;
}

export const mediaKinds = ["mapLogo", "radar", "grenadeLineupImage", "grenadeLineupVideo"] as const;
export const MediaKind = Schema.Literals(mediaKinds);
export type MediaKind = typeof MediaKind.Type;

export const mediaKindRules: Record<MediaKind, MediaKindRules> = {
  mapLogo: {
    types: ["image/webp"],
    maxBytes: 1 * mebibyte,
    upload: ["map.create", "map.update"],
    read: "map.read",
  },
  radar: {
    types: ["image/webp"],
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

/** Image types a Member may pick. The browser converts each to WebP before uploading. */
export const imageTypes = ["image/jpeg", "image/png", "image/webp"] as const;
export type ImageType = (typeof imageTypes)[number];

/** Video types a Member may pick. The browser converts each to H.264 and AAC before uploading. */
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

const typeOf = (bytes: Uint8Array): Option.Option<ImageType | VideoType> =>
  Option.fromNullishOr(
    signatures.find((signature) =>
      signature.bytes.every(({ at, is }) => is.every((byte, index) => bytes[at + index] === byte)),
    )?.type,
  );

/**
 * The file type, read from the file's first bytes rather than trusting the name or
 * the type the browser reports. SVG isn't accepted, since it can carry scripts.
 */
export const imageTypeOf = (bytes: Uint8Array): Option.Option<ImageType> =>
  Option.filter(typeOf(bytes), (type): type is ImageType =>
    (imageTypes as ReadonlyArray<string>).includes(type),
  );

/** Whether a file looks like an MP4, from its first bytes. Its codecs aren't checked. */
export const videoTypeOf = (bytes: Uint8Array): Option.Option<VideoType> =>
  Option.filter(typeOf(bytes), (type): type is VideoType =>
    (videoTypes as ReadonlyArray<string>).includes(type),
  );

/** The type the server stores `bytes` as, if it stores that type at all. */
export const storedTypeOf = (bytes: Uint8Array): Option.Option<StoredType> =>
  Option.filter(typeOf(bytes), (type): type is StoredType =>
    (storedTypes as ReadonlyArray<string>).includes(type),
  );

export const UploadedMedia = Schema.Struct({ id: MediaId });
export type UploadedMedia = typeof UploadedMedia.Type;

export class SignInRequired extends Schema.TaggedError<
  SignInRequired,
  { readonly brand: unique symbol }
>()("SignInRequired", {}, { httpApiStatus: 401 }) {}

export class UploadNotAllowed extends Schema.TaggedError<
  UploadNotAllowed,
  { readonly brand: unique symbol }
>()("UploadNotAllowed", {}, { httpApiStatus: 403 }) {}

export class MediaTooLarge extends Schema.TaggedError<
  MediaTooLarge,
  { readonly brand: unique symbol }
>()("MediaTooLarge", { maxBytes: Schema.Finite }, { httpApiStatus: 413 }) {}

export class UnsupportedMediaType extends Schema.TaggedError<
  UnsupportedMediaType,
  { readonly brand: unique symbol }
>()("UnsupportedMediaType", {}, { httpApiStatus: 415 }) {}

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
      error: [SignInRequired, UploadNotAllowed, MediaTooLarge, UnsupportedMediaType],
    }),
  )
  .add(
    HttpApiEndpoint.get("download", "/media/:mediaId", {
      params: { mediaId: Schema.String },
      success: Bytes,
      error: [SignInRequired, MediaNotFound],
    }),
  );

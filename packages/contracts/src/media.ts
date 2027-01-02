import type { Permission } from "./access.ts";

import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup, HttpApiSchema } from "effect/http-api";

import { apiPrefix } from "./api-prefix.ts";
import { SignInRequired } from "./auth.ts";
import { ServiceUnavailable } from "./service-unavailable.ts";

export const MediaId = Schema.String.pipe(Schema.check(Schema.isUUID(4)), Schema.brand("MediaId"));
export type MediaId = typeof MediaId.Type;

const mediaRoute = "/media";

export const mediaPath = `${apiPrefix}${mediaRoute}` as const;

export const mediaUrlOf = (id: MediaId): string => `${mediaPath}/${id}`;

const mebibyte = 1024 * 1024;

const storedTypes = ["image/webp", "image/svg+xml", "video/mp4"] as const;
export const StoredType = Schema.Literals(storedTypes);
export type StoredType = typeof StoredType.Type;

interface MediaKindRules {
  readonly types: ReadonlyArray<StoredType>;
  readonly maxBytes: number;
  readonly upload: ReadonlyArray<Permission>;
  readonly read: Permission;
}

export const imageKinds = ["mapLogo", "radar", "grenadeLineupImage"] as const;
export const mediaKinds = [...imageKinds, "grenadeLineupVideo"] as const;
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

const UploadedMedia = Schema.Struct({ id: MediaId });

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
  ContentTypeNotAllowed: { kind: MediaKind },
  UnrecognizedMediaType: { kind: MediaKind },
  MediaTypeNotAllowed: { kind: MediaKind, contentType: StoredType },
  UnusableSvg: { kind: MediaKind, problem: SvgProblem },
});

export class UnsupportedMediaType extends Schema.TaggedError<
  UnsupportedMediaType,
  { readonly brand: unique symbol }
>()("UnsupportedMediaType", { reason: UnsupportedMediaReason }, { httpApiStatus: 415 }) {}

export class MediaNotFound extends Schema.TaggedError<
  MediaNotFound,
  { readonly brand: unique symbol }
>()("MediaNotFound", {}, { httpApiStatus: 404 }) {}

const Bytes = Schema.Uint8Array.pipe(HttpApiSchema.asUint8Array());

export const Media = HttpApiGroup.make("media")
  .add(
    HttpApiEndpoint.post("upload", mediaRoute, {
      query: { kind: MediaKind },
      payload: Bytes,
      success: UploadedMedia,
      error: [
        SignInRequired,
        UploadNotAllowed,
        MediaTooLarge,
        UnsupportedMediaType,
        ServiceUnavailable,
      ],
    }),
  )
  .add(
    HttpApiEndpoint.get("download", `${mediaRoute}/:mediaId`, {
      params: { mediaId: Schema.String },
      success: Bytes,
      error: [SignInRequired, MediaNotFound, ServiceUnavailable],
    }),
  );

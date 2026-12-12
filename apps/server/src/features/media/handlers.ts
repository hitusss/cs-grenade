import * as Effect from "effect/Effect";
import * as HttpApiBuilder from "effect/http-api/HttpApiBuilder";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { ServerApi } from "@cs-grenade/contracts/api";
import {
  MediaId,
  mediaKindRules,
  MediaNotFound,
  MediaTooLarge,
  SignInRequired,
  storedTypeOf,
  UnsupportedMediaType,
  UploadNotAllowed,
  type MediaKind,
} from "@cs-grenade/contracts/media";
import { can } from "@cs-grenade/sync";

import { RequestServices } from "../../http/request-services.ts";
import { MemberAccess } from "../access/member-access.ts";
import { Auth } from "../auth/auth.ts";
import { rangeRequestOf, servedRange, type RangeRequest } from "./byte-range.ts";
import { MediaRecords } from "./media-records.ts";
import { MediaStore, mediaKey, type StoredMedia } from "./media-store.ts";

const signedInUser = Effect.fnUntraced(function* (request: HttpServerRequest.HttpServerRequest) {
  const web = yield* Effect.orDie(HttpServerRequest.toWeb(request));
  const userID = yield* (yield* Auth).userID(web.headers);
  if (Option.isNone(userID)) return yield* new SignInRequired();
  return userID.value;
});

/** Uploads a file of `kind`, following that kind's rules. It's unused until saved with something. */
export const upload = Effect.fn("media.upload")(function* (
  request: HttpServerRequest.HttpServerRequest,
  kind: MediaKind,
  bytes: Uint8Array,
) {
  const userID = yield* signedInUser(request);
  const rules = mediaKindRules[kind];
  const access = yield* (yield* MemberAccess).load(userID);
  if (!rules.upload.some((permission) => can(access, permission))) {
    return yield* new UploadNotAllowed();
  }
  if (bytes.byteLength > rules.maxBytes) {
    return yield* new MediaTooLarge({ maxBytes: rules.maxBytes });
  }
  const type = storedTypeOf(bytes);
  if (Option.isNone(type) || !rules.types.includes(type.value)) {
    return yield* new UnsupportedMediaType();
  }
  const id = MediaId.make(crypto.randomUUID());
  yield* (yield* MediaRecords).record({ id, kind, uploadedById: userID });
  yield* (yield* MediaStore).put(mediaKey(id), bytes, type.value);
  return { id };
});

const isMediaId = Schema.is(MediaId);

const servingHeaders = {
  // A Media id always points to the same bytes; a new upload gets a new id.
  "cache-control": "private, max-age=31536000, immutable",
  "x-content-type-options": "nosniff",
  "accept-ranges": "bytes",
};

/** The file, or the part of it asked for. */
const mediaResponse = (
  media: StoredMedia,
  wanted: RangeRequest,
  fallbackType: string | undefined,
) => {
  const { body, size, etag, contentType } = media;
  const range = servedRange(wanted, size);
  return HttpServerResponse.raw(body, {
    status: range === undefined ? 200 : 206,
    contentType: contentType ?? fallbackType,
    contentLength: range === undefined ? size : range.length,
    headers: {
      ...servingHeaders,
      etag,
      ...(range === undefined
        ? {}
        : { "content-range": `bytes ${range.offset}-${range.offset + range.length - 1}/${size}` }),
    },
  });
};

/** Says the part asked for is past the end, giving the file's size, read only then. */
const unsatisfiableResponse = Effect.fnUntraced(function* (key: string) {
  const info = yield* (yield* MediaStore).head(key);
  if (Option.isNone(info)) return yield* new MediaNotFound();
  return HttpServerResponse.empty({
    status: 416,
    headers: { ...servingHeaders, "content-range": `bytes */${info.value.size}` },
  });
});

/**
 * Serves media to the Members its kind lets see it, and an unused upload only to its
 * uploader. To everyone else, it looks like it doesn't exist. Asked for a part of the
 * file, as browsers do to play and seek videos, it serves only that part.
 */
export const download = Effect.fn("media.download")(function* (
  request: HttpServerRequest.HttpServerRequest,
  mediaId: string,
) {
  const userID = yield* signedInUser(request);
  if (!isMediaId(mediaId)) return yield* new MediaNotFound();
  const record = yield* (yield* MediaRecords).find(mediaId);
  if (Option.isNone(record)) return yield* new MediaNotFound();
  const rules = mediaKindRules[record.value.kind];
  const visible = record.value.attached
    ? can(yield* (yield* MemberAccess).load(userID), rules.read)
    : record.value.uploadedById === userID;
  if (!visible) return yield* new MediaNotFound();
  const key = mediaKey(mediaId);
  const wanted = rangeRequestOf(request.headers["range"]);
  return yield* (yield* MediaStore).get(key, wanted).pipe(
    Effect.flatMap(
      Option.match({
        onNone: () => Effect.fail(new MediaNotFound()),
        onSome: (media) => Effect.succeed(mediaResponse(media, wanted, rules.types[0])),
      }),
    ),
    Effect.catchTag("RangeNotSatisfiable", () => unsatisfiableResponse(key)),
  );
});

const unexpected = [
  "ConfigError",
  "AuthError",
  "MemberAccessError",
  "MediaRecordsError",
  "MediaStoreError",
] as const;

export const MediaHandlers = HttpApiBuilder.group(ServerApi, "media", (handlers) =>
  handlers
    .handle("upload", ({ query, payload, request }) =>
      upload(request, query.kind, payload).pipe(
        Effect.provide(RequestServices),
        Effect.catchTag(unexpected, Effect.die),
      ),
    )
    .handle("download", ({ params, request }) =>
      download(request, params.mediaId).pipe(
        Effect.provide(RequestServices),
        Effect.catchTag(unexpected, Effect.die),
      ),
    ),
);

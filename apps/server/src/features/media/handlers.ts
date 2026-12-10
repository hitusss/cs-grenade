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
import { MediaRecords } from "./media-records.ts";
import { MediaStore, mediaKey } from "./media-store.ts";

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

/**
 * Serves media to the Members its kind lets see it, and an unused upload only to its
 * uploader. To everyone else, it looks like it doesn't exist.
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
  const media = yield* (yield* MediaStore).get(mediaKey(mediaId));
  if (Option.isNone(media)) return yield* new MediaNotFound();
  return HttpServerResponse.raw(media.value.body, {
    contentType: media.value.contentType ?? rules.types[0],
    contentLength: media.value.size,
    headers: {
      etag: media.value.etag,
      // A Media id always points to the same bytes; a new upload gets a new id.
      "cache-control": "private, max-age=31536000, immutable",
      "x-content-type-options": "nosniff",
    },
  });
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

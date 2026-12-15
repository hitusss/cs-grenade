import * as Effect from "effect/Effect";
import * as HttpApiBuilder from "effect/http-api/HttpApiBuilder";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { ServerApi } from "@cs-grenade/contracts/api";
import {
  MediaId,
  MediaNotFound,
  SignInRequired,
  type MediaKind,
} from "@cs-grenade/contracts/media";

import { Auth } from "@/features/auth/auth";
import { RequestServices } from "@/http/request-services";
import { operations } from "@/telemetry-names";
import { rangeRequestOf, servedRange, type RangeRequest } from "./byte-range.ts";
import { MediaStore, type StoredMedia } from "./media-store.ts";
import { uploadMedia, visibleMedia } from "./media.ts";

const signedInUser = Effect.fnUntraced(function* (request: HttpServerRequest.HttpServerRequest) {
  const web = yield* Effect.orDie(HttpServerRequest.toWeb(request));
  const userID = yield* (yield* Auth).userID(web.headers);
  if (Option.isNone(userID)) return yield* new SignInRequired();
  return userID.value;
});

export const upload = Effect.fnUntraced(function* (
  request: HttpServerRequest.HttpServerRequest,
  kind: MediaKind,
  bytes: Uint8Array,
) {
  return yield* uploadMedia(yield* signedInUser(request), kind, bytes);
});

const isMediaId = Schema.is(MediaId);

const servingHeaders = {
  "cache-control": "private, max-age=31536000, immutable",
  "x-content-type-options": "nosniff",
  "accept-ranges": "bytes",
};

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

const unsatisfiableResponse = Effect.fnUntraced(function* (key: string) {
  const info = yield* (yield* MediaStore).head(key);
  if (Option.isNone(info)) return yield* new MediaNotFound();
  return HttpServerResponse.empty({
    status: 416,
    headers: { ...servingHeaders, "content-range": `bytes */${info.value.size}` },
  });
});

export const download = Effect.fn(operations.download)(function* (
  request: HttpServerRequest.HttpServerRequest,
  mediaId: string,
) {
  const userID = yield* signedInUser(request);
  if (!isMediaId(mediaId)) return yield* new MediaNotFound();
  const { key, fallbackType } = yield* visibleMedia(userID, mediaId);
  const wanted = rangeRequestOf(request.headers["range"]);
  return yield* (yield* MediaStore).get(key, wanted).pipe(
    Effect.flatMap(
      Option.match({
        onNone: () => Effect.fail(new MediaNotFound()),
        onSome: (media) => Effect.succeed(mediaResponse(media, wanted, fallbackType)),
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

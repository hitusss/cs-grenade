import { Effect, Option, Schema } from "effect";
import { type HttpServerRequest, HttpServerResponse } from "effect/http";
import { HttpApiBuilder } from "effect/http-api";

import { ServerApi } from "@cs-grenade/contracts/api";
import {
  MediaId,
  MediaNotFound,
  SignInRequired,
  type MediaKind,
} from "@cs-grenade/contracts/media";

import { Auth } from "@/features/auth/auth";
import { MediaServices } from "@/http/request-services";
import { unavailable } from "@/http/unavailable";
import { operations } from "@/telemetry-names";
import { rangeRequestOf, servedRange, RangeRequest } from "./byte-range.ts";
import { MediaStore, type StoredMedia } from "./media-store.ts";
import { uploadMedia, visibleMedia } from "./media.ts";

const signedInUser = Effect.fn(operations.signedInUser)(function* (
  request: HttpServerRequest.HttpServerRequest,
) {
  const userID = yield* (yield* Auth).userID(new Headers(request.headers));
  if (Option.isNone(userID)) return yield* new SignInRequired();
  return userID.value;
});

export const upload = Effect.fn(operations.uploadRequest)(function* (
  request: HttpServerRequest.HttpServerRequest,
  kind: MediaKind,
  bytes: Uint8Array,
) {
  return yield* uploadMedia(yield* signedInUser(request), kind, bytes);
});

const isMediaId = Schema.is(MediaId);

const servingHeaders = {
  vary: "Cookie",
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
      "cache-control": "private, max-age=31536000, immutable",
      etag,
      ...(range === undefined
        ? {}
        : { "content-range": `bytes ${range.offset}-${range.offset + range.length - 1}/${size}` }),
    },
  });
};

const mediaInfo = Effect.fnUntraced(function* (key: string) {
  const info = yield* (yield* MediaStore).head(key);
  if (Option.isNone(info)) return yield* new MediaNotFound();
  return info.value;
});

const unsatisfiableResponse = ({ size }: { readonly size: number }) =>
  HttpServerResponse.empty({
    status: 416,
    headers: {
      ...servingHeaders,
      "cache-control": "private, no-store",
      "content-range": `bytes */${size}`,
    },
  });

export const download = Effect.fn(operations.download)(function* (
  request: HttpServerRequest.HttpServerRequest,
  mediaId: string,
) {
  const userID = yield* signedInUser(request);
  if (!isMediaId(mediaId)) return yield* new MediaNotFound();
  const { key, fallbackType } = yield* visibleMedia(userID, mediaId);
  let wanted = rangeRequestOf(request.headers["range"]);
  const validator = request.headers["if-range"];
  if (
    wanted._tag !== "Whole" &&
    (validator !== undefined || (wanted._tag === "Last" && wanted.suffix === 0))
  ) {
    const info = yield* mediaInfo(key);
    if (validator !== undefined && validator !== info.etag) wanted = RangeRequest.Whole();
    else if (servedRange(wanted, info.size)?.length === 0) return unsatisfiableResponse(info);
  }
  return yield* (yield* MediaStore).get(key, wanted).pipe(
    Effect.flatMap(
      Option.match({
        onNone: () => Effect.fail(new MediaNotFound()),
        onSome: (media) => Effect.succeed(mediaResponse(media, wanted, fallbackType)),
      }),
    ),
    Effect.catchTag("RangeNotSatisfiable", () => Effect.map(mediaInfo(key), unsatisfiableResponse)),
  );
});

const infrastructureFailures = [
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
        Effect.provide(MediaServices),
        Effect.catchTag(infrastructureFailures, unavailable),
      ),
    )
    .handle("download", ({ params, request }) =>
      download(request, params.mediaId).pipe(
        Effect.provide(MediaServices),
        Effect.catchTag(infrastructureFailures, unavailable),
      ),
    ),
);

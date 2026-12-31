import type { HttpServerRequest } from "effect/http";

import { Data, Effect, Layer, Schema } from "effect";
import { SecureRandom } from "effect/crypto";
import { HttpApiBuilder } from "effect/http-api";

import { ServerApi } from "@cs-grenade/contracts/api";
import {
  MediaId,
  MediaNotFound,
  UnsupportedMediaReason,
  UnsupportedMediaType,
  type MediaKind,
} from "@cs-grenade/contracts/media";
import { Database } from "@cs-grenade/db";

import { MemberAccess } from "@/features/access/member-access";
import { Auth } from "@/features/auth/auth";
import { signedInUser } from "@/features/auth/signed-in-user";
import { unavailable } from "@/http/unavailable";
import { MediaRecords } from "./media-records.ts";
import { serveMedia } from "./media-response.ts";
import { uploadMedia, visibleMedia } from "./media.ts";
import { operations } from "./telemetry-names.ts";

const MediaServices = Layer.provide(
  Layer.mergeAll(Auth.layer, MemberAccess.layer, MediaRecords.layer),
  Database.layer,
);

const uploadContentType = "application/octet-stream";

export const upload = Effect.fn(operations.uploadRequest)(function* (
  request: HttpServerRequest.HttpServerRequest,
  kind: MediaKind,
) {
  if (request.headers["content-type"] !== uploadContentType) {
    return yield* new UnsupportedMediaType({
      reason: UnsupportedMediaReason.cases.ContentTypeNotAllowed.make({ kind }),
    });
  }

  const userId = yield* signedInUser(request);

  return yield* uploadMedia(userId, { kind, request }).pipe(
    Effect.provide(SecureRandom.layerWebCrypto),
    Effect.catchTags({
      UnrecognizedMediaType: ({ kind }) =>
        Effect.fail(
          new UnsupportedMediaType({
            reason: UnsupportedMediaReason.cases.UnrecognizedMediaType.make({ kind }),
          }),
        ),
      MediaTypeNotAllowed: ({ kind, contentType }) =>
        Effect.fail(
          new UnsupportedMediaType({
            reason: UnsupportedMediaReason.cases.MediaTypeNotAllowed.make({ kind, contentType }),
          }),
        ),
      UnusableSvg: ({ kind, problem }) =>
        Effect.fail(
          new UnsupportedMediaType({
            reason: UnsupportedMediaReason.cases.UnusableSvg.make({ kind, problem }),
          }),
        ),
      HttpServerError: Effect.die,
    }),
  );
});

class InvalidMediaId extends Data.TaggedError("InvalidMediaId")<{ readonly id: string }> {}

const isMediaId = Schema.is(MediaId);

export const download = Effect.fn(operations.download)(
  function* (request: HttpServerRequest.HttpServerRequest, mediaId: string) {
    const userId = yield* signedInUser(request);
    if (!isMediaId(mediaId)) {
      return yield* new InvalidMediaId({ id: mediaId });
    }

    const media = yield* visibleMedia(userId, mediaId);

    return yield* serveMedia(request.headers, media);
  },
  Effect.catchTag(
    ["InvalidMediaId", "MediaRecordMissing", "MediaReadDenied", "UnusedMediaNotOwned"],
    () => Effect.fail(new MediaNotFound()),
  ),
);

const infrastructureFailures = [
  "ConfigError",
  "AuthError",
  "InvalidSessionUserId",
  "MemberAccessError",
  "MediaRecordsError",
  "MediaStoreError",
] as const;

export const MediaHandlers = HttpApiBuilder.group(ServerApi, "media", (handlers) =>
  handlers
    .handleRaw("upload", ({ query, request }) =>
      upload(request, query.kind).pipe(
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

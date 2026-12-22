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

const MediaServices = Layer.mergeAll(Auth.layer, MemberAccess.layer, MediaRecords.layer).pipe(
  Layer.provide(Database.layer),
);

export const upload = Effect.fn(operations.uploadRequest)(function* (
  request: HttpServerRequest.HttpServerRequest,
  media: { readonly kind: MediaKind; readonly bytes: Uint8Array },
) {
  const userID = yield* signedInUser(request);

  return yield* uploadMedia(userID, media).pipe(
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
    }),
  );
});

class InvalidMediaId extends Data.TaggedError("InvalidMediaId")<{ readonly id: string }> {}

const isMediaId = Schema.is(MediaId);

export const download = Effect.fn(operations.download)(
  function* (request: HttpServerRequest.HttpServerRequest, mediaId: string) {
    const userID = yield* signedInUser(request);
    if (!isMediaId(mediaId)) {
      return yield* new InvalidMediaId({ id: mediaId });
    }

    const media = yield* visibleMedia(userID, mediaId);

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
    .handle("upload", ({ query, payload, request }) =>
      upload(request, { kind: query.kind, bytes: payload }).pipe(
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

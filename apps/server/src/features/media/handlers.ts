import type { MediaKind } from "@cs-grenade/contracts/media";
import type { HttpServerRequest } from "effect/http";

import { Effect, Layer, Schema } from "effect";
import { SecureRandom } from "effect/crypto";
import { HttpServerResponse } from "effect/http";
import { HttpApiBuilder } from "effect/http-api";

import { ServerApi } from "@cs-grenade/contracts/api";
import {
  MediaId,
  MediaNotFound,
  UnsupportedMediaReason,
  UnsupportedMediaType,
} from "@cs-grenade/contracts/media";
import { Database } from "@cs-grenade/db";
import { clientClosedRequest } from "@cs-grenade/observability";

import { MemberAccess } from "@/features/access/member-access";
import { Auth } from "@/features/auth/auth";
import { signedInUser } from "@/features/auth/signed-in-user";
import { unavailable } from "@/http/unavailable";
import { MediaRecords } from "./media-records.ts";
import { serveMedia } from "./media-response.ts";
import { fields, operations } from "./telemetry-names.ts";
import { uploadMedia } from "./upload-media.ts";
import { visibleMedia } from "./visible-media.ts";

const MediaServices = Layer.provide(
  Layer.mergeAll(Auth.layer, MemberAccess.layer, MediaRecords.layer),
  Database.layer,
);

const uploadContentType = "application/octet-stream";

const recordRejection = ({ reason }: UnsupportedMediaType) =>
  Effect.annotateCurrentSpan({
    [fields.rejection]: reason._tag,
    ...(UnsupportedMediaReason.guards.UnusableSvg(reason)
      ? { [fields.svgProblem]: reason.problem._tag }
      : {}),
  });

export const upload = Effect.fn(operations.uploadRequest)(
  function* (request: HttpServerRequest.HttpServerRequest, kind: MediaKind) {
    if (request.headers["content-type"] !== uploadContentType) {
      return yield* new UnsupportedMediaType({
        reason: UnsupportedMediaReason.cases.ContentTypeNotAllowed.make({ kind }),
      });
    }

    const userId = yield* signedInUser(request);

    return yield* uploadMedia(userId, { kind, request }).pipe(
      Effect.provide(SecureRandom.layerWebCrypto),
    );
  },
  Effect.tapErrorTag("UnsupportedMediaType", recordRejection),
);

export const respondToUpload = (request: HttpServerRequest.HttpServerRequest, kind: MediaKind) =>
  Effect.catchTag(upload(request, kind), "HttpServerError", () =>
    Effect.succeed(HttpServerResponse.empty({ status: clientClosedRequest })),
  );

const isMediaId = Schema.is(MediaId);

export const download = Effect.fn(operations.download)(function* (
  request: HttpServerRequest.HttpServerRequest,
  mediaId: string,
) {
  const userId = yield* signedInUser(request);
  if (!isMediaId(mediaId)) {
    return yield* new MediaNotFound();
  }

  const media = yield* visibleMedia(userId, mediaId);

  return yield* serveMedia(request.headers, media);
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
    .handleRaw("upload", ({ query, request }) =>
      respondToUpload(request, query.kind).pipe(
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

import type { UserId } from "@cs-grenade/contracts/auth";
import type { HttpServerRequest } from "effect/http";

import { Array, Data, Effect, Option } from "effect";
import { SecureRandom } from "effect/crypto";

import {
  MediaId,
  mediaKindRules,
  MediaTooLarge,
  storedTypeOf,
  UploadNotAllowed,
  type MediaKind,
  type StoredType,
  type SvgProblem,
} from "@cs-grenade/contracts/media";
import { svgProblemOf } from "@cs-grenade/contracts/svg-problem";
import { can } from "@cs-grenade/sync";

import { MemberAccess } from "@/features/access/member-access";
import { readBody } from "@/http/read-body";
import { MediaRecords } from "./media-records.ts";
import { MediaStore, mediaKey } from "./media-store.ts";
import { fields, operations } from "./telemetry-names.ts";

class UnrecognizedMediaType extends Data.TaggedError("UnrecognizedMediaType")<{
  readonly kind: MediaKind;
}> {}

class MediaTypeNotAllowed extends Data.TaggedError("MediaTypeNotAllowed")<{
  readonly kind: MediaKind;
  readonly contentType: StoredType;
}> {}

class UnusableSvg extends Data.TaggedError("UnusableSvg")<{
  readonly kind: MediaKind;
  readonly problem: SvgProblem;
}> {}

export const uploadMedia = Effect.fn(operations.upload)(function* (
  userID: UserId,
  {
    kind,
    request,
  }: { readonly kind: MediaKind; readonly request: HttpServerRequest.HttpServerRequest },
) {
  yield* Effect.annotateCurrentSpan(fields.mediaKind, kind);

  const rules = mediaKindRules[kind];
  const members = yield* MemberAccess;
  const access = yield* members.load(userID);

  if (!Array.some(rules.upload, (permission) => can(access, permission))) {
    return yield* new UploadNotAllowed();
  }

  const bytes = yield* Effect.catchTag(readBody(request, rules), "BodyTooLarge", ({ maxBytes }) =>
    Effect.fail(new MediaTooLarge({ maxBytes })),
  );
  yield* Effect.annotateCurrentSpan(fields.mediaBytes, bytes.byteLength);

  const contentType = storedTypeOf(bytes);
  if (Option.isNone(contentType)) {
    return yield* new UnrecognizedMediaType({ kind });
  }

  if (!Array.contains(rules.types, contentType.value)) {
    return yield* new MediaTypeNotAllowed({ kind, contentType: contentType.value });
  }

  if (contentType.value === "image/svg+xml") {
    const problem = svgProblemOf(bytes);
    if (Option.isSome(problem)) {
      return yield* new UnusableSvg({ kind, problem: problem.value });
    }
  }

  const random = yield* SecureRandom.SecureRandom;
  const uuid = yield* random.uuidV4();
  const id = MediaId.make(uuid);
  const records = yield* MediaRecords;
  yield* records.record({ id, kind, uploadedById: userID });
  const store = yield* MediaStore;
  yield* store.put(mediaKey(id), { bytes, contentType: contentType.value });

  return { id };
});

class MediaRecordMissing extends Data.TaggedError("MediaRecordMissing")<{ readonly id: MediaId }> {}

class MediaReadDenied extends Data.TaggedError("MediaReadDenied")<{ readonly id: MediaId }> {}

class UnusedMediaNotOwned extends Data.TaggedError("UnusedMediaNotOwned")<{
  readonly id: MediaId;
}> {}

export const visibleMedia = Effect.fn(operations.visibleMedia)(function* (
  userID: UserId,
  id: MediaId,
) {
  const records = yield* MediaRecords;
  const storedRecord = yield* records.find(id);
  if (Option.isNone(storedRecord)) {
    return yield* new MediaRecordMissing({ id });
  }

  const record = storedRecord.value;
  const rules = mediaKindRules[record.kind];
  if (record.attached) {
    const members = yield* MemberAccess;
    const access = yield* members.load(userID);
    if (!can(access, rules.read)) {
      return yield* new MediaReadDenied({ id });
    }
  } else if (!Option.contains(record.uploadedById, userID)) {
    return yield* new UnusedMediaNotOwned({ id });
  }

  return { key: mediaKey(id), defaultContentType: Array.head(rules.types) };
});

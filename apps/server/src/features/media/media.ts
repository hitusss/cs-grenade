import type { UserId } from "@cs-grenade/contracts/auth";

import { Effect, Option } from "effect";

import {
  MediaId,
  mediaKindRules,
  MediaNotFound,
  MediaTooLarge,
  storedTypeOf,
  UnsupportedMediaType,
  UploadNotAllowed,
  type MediaKind,
} from "@cs-grenade/contracts/media";
import { can } from "@cs-grenade/sync";

import { MemberAccess } from "@/features/access/member-access";
import { fields, operations } from "@/telemetry-names";
import { MediaRecords } from "./media-records.ts";
import { MediaStore, mediaKey } from "./media-store.ts";

export const uploadMedia = Effect.fn(operations.upload)(function* (
  userID: UserId,
  kind: MediaKind,
  bytes: Uint8Array,
) {
  yield* Effect.annotateCurrentSpan({
    [fields.mediaKind]: kind,
    [fields.mediaBytes]: bytes.byteLength,
  });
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

export const visibleMedia = Effect.fn(operations.visibleMedia)(function* (
  userID: UserId,
  id: MediaId,
) {
  const record = yield* (yield* MediaRecords).find(id);
  if (Option.isNone(record)) return yield* new MediaNotFound();
  const rules = mediaKindRules[record.value.kind];
  const visible = record.value.attached
    ? can(yield* (yield* MemberAccess).load(userID), rules.read)
    : record.value.uploadedById === userID;
  if (!visible) return yield* new MediaNotFound();
  return { key: mediaKey(id), fallbackType: rules.types[0] };
});

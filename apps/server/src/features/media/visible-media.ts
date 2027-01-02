import type { UserId } from "@cs-grenade/contracts/auth";
import type { MediaId } from "@cs-grenade/contracts/media";

import { Array, Effect, Option } from "effect";

import { mediaKindRules, MediaNotFound } from "@cs-grenade/contracts/media";
import { can } from "@cs-grenade/sync";

import { MemberAccess } from "@/features/access/member-access";
import { MediaRecords } from "./media-records.ts";
import { mediaKeyOf } from "./media-store.ts";
import { operations } from "./telemetry-names.ts";

export const visibleMedia = Effect.fn(operations.visibleMedia)(function* (
  userId: UserId,
  id: MediaId,
) {
  const records = yield* MediaRecords;
  const storedRecord = yield* records.find(id);
  if (Option.isNone(storedRecord)) {
    return yield* new MediaNotFound();
  }

  const record = storedRecord.value;
  const rules = mediaKindRules[record.kind];
  if (record.attached) {
    const members = yield* MemberAccess;
    const access = yield* members.load(userId);
    if (!can(access, rules.read)) {
      return yield* new MediaNotFound();
    }
  } else if (!Option.contains(record.uploadedById, userId)) {
    return yield* new MediaNotFound();
  }

  return { key: mediaKeyOf(id), defaultContentType: Array.head(rules.types) };
});

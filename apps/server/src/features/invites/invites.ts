import type { InviteSecret } from "@cs-grenade/contracts/invites";

import { Clock, DateTime, Effect, Option } from "effect";

import { findInviteBySecret } from "@cs-grenade/auth";
import { InviteNotFound, InvitePreview } from "@cs-grenade/contracts/invites";
import { Database } from "@cs-grenade/db";

import { operations } from "./telemetry-names.ts";

export const previewInvite = Effect.fn(operations.preview)(function* (secret: InviteSecret) {
  const database = yield* Database;
  const now = yield* Clock.currentTimeMillis;
  const invite = yield* findInviteBySecret(database, { secret, now });
  if (Option.isNone(invite)) {
    return yield* new InviteNotFound();
  }

  const expiresAt = Option.map(invite.value.expiresAt, (millis) => DateTime.makeUnsafe(millis));

  return InvitePreview.make({ expiresAt: Option.getOrNull(expiresAt) });
});

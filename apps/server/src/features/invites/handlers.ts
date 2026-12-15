import { zeroDrizzle } from "@rocicorp/zero/server/adapters/drizzle";
import { Clock, DateTime, Effect, Schema } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import { ServerApi } from "@cs-grenade/contracts/api";
import { InviteNotFound } from "@cs-grenade/contracts/invites";
import { Database } from "@cs-grenade/db";
import { findUsableInvite, schema } from "@cs-grenade/sync";

import { observeOperation } from "@/operation-telemetry";
import { operations } from "@/telemetry-names";

export class InviteLookupError extends Schema.TaggedError<
  InviteLookupError,
  { readonly brand: unique symbol }
>()("InviteLookupError", { cause: Schema.Defect() }) {}

const preview = Effect.fn(operations.invite)(function* (inviteId: string) {
  const db = zeroDrizzle(schema, yield* Database);
  const now = yield* Clock.currentTimeMillis;
  const found = yield* findUsableInvite(db, inviteId, now).pipe(
    Effect.mapError((cause) => new InviteLookupError({ cause })),
    observeOperation(operations.invite),
  );
  if (found === undefined) return yield* new InviteNotFound();
  return {
    expiresAt: found.expiresAt === null ? null : DateTime.makeUnsafe(found.expiresAt),
  };
});

export const InviteHandlers = HttpApiBuilder.group(ServerApi, "invites", (handlers) =>
  handlers.handle("preview", ({ params }) =>
    preview(params.inviteId).pipe(
      Effect.provide(Database.layer),
      Effect.catchTag(["ConfigError", "InviteLookupError"], Effect.die),
    ),
  ),
);

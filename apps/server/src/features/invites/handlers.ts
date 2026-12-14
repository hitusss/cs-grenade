import { zeroDrizzle } from "@rocicorp/zero/server/adapters/drizzle";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as HttpApiBuilder from "effect/http-api/HttpApiBuilder";

import { ServerApi } from "@cs-grenade/contracts/api";
import { InviteNotFound } from "@cs-grenade/contracts/invites";
import { Database } from "@cs-grenade/db";
import { findUsableInvite, schema } from "@cs-grenade/sync";

import { observeOperation } from "../../operation-telemetry.ts";
import { operations } from "../../telemetry-names.ts";

const preview = Effect.fn(operations.invite)(function* (inviteId: string) {
  const db = zeroDrizzle(schema, yield* Database);
  const found = yield* Effect.promise(() => findUsableInvite(db, inviteId, Date.now())).pipe(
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
      Effect.catchTag("ConfigError", Effect.die),
    ),
  ),
);

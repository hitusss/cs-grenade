import type { UserId } from "@cs-grenade/contracts/auth";
import type { Transaction } from "@rocicorp/zero";
import type { SyncSchema } from "../schema.ts";

import { Effect, Schema } from "effect";

import { InviteId } from "@cs-grenade/contracts/invites";

import { operation, query } from "../database.ts";
import { zql } from "../schema.ts";
import { syncOperation } from "../telemetry-names.ts";

// Postgres cascades to the Member's Invites, but Zero's client store needs them deleted too.
export const deleteInvitesOfMember = Effect.fn(syncOperation("Members.deleteInvites"))(function* (
  tx: Transaction<SyncSchema>,
  userId: UserId,
) {
  const invites = yield* query("Members.invites", {
    schema: Schema.Array(Schema.Struct({ id: InviteId })),
    run: () => tx.run(zql.invite.where("createdById", userId)),
  });
  for (const invite of invites) {
    yield* operation("Members.deleteInvite", () => tx.mutate.invite.delete({ id: invite.id }));
  }
});

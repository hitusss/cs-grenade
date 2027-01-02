import type { UserId } from "@cs-grenade/contracts/auth";
import type { Transaction } from "@rocicorp/zero";
import type { SyncSchema } from "../schema.ts";

import { Effect, Schema } from "effect";

import { InviteId } from "@cs-grenade/contracts/invites";

import { operation, query } from "../database.ts";
import { zql } from "../schema.ts";

export const deleteInvitesOfMemberOnClient = Effect.fn("Members.deleteInvitesOnClient")(function* (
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

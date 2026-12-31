import type { RoleId } from "@cs-grenade/contracts/access";

import { Array, Effect, Option, Schema } from "effect";

import { UserId } from "@cs-grenade/contracts/auth";
import { InviteId } from "@cs-grenade/contracts/invites";

import { roleGrantOf } from "../access/access.ts";
import { loadAccess, type QueryRunner } from "../access/load-access.ts";
import { GrantedRole } from "../access/stored-role.ts";
import { query } from "../database.ts";
import { zql } from "../schema.ts";
import { syncOperation } from "../telemetry-names.ts";
import { inviteBlock } from "./invite-block.ts";

const StoredInvite = Schema.Struct({
  id: InviteId,
  createdById: UserId,
  expiresAt: Schema.OptionFromNullOr(Schema.Finite),
  inviteRoles: Schema.Array(Schema.Struct({ role: GrantedRole })),
});

export interface UsableInvite {
  readonly id: InviteId;
  readonly expiresAt: Option.Option<number>;
  readonly roleIds: ReadonlyArray<RoleId>;
}

export const findUsableInvite = Effect.fn(syncOperation("Invites.findUsable"))(function* (
  db: QueryRunner,
  { inviteId, now }: { readonly inviteId: InviteId; readonly now: number },
) {
  const storedInvite = yield* query("Invites.lookup", {
    schema: Schema.OptionFromUndefinedOr(StoredInvite),
    run: () =>
      db.run(
        zql.invite
          .where("id", inviteId)
          .where((row) => row.or(row.cmp("expiresAt", "IS", null), row.cmp("expiresAt", ">", now)))
          .related("inviteRoles", (inviteRole) =>
            inviteRole.related("role", (role) => role.related("rolePermissions")),
          )
          .one(),
      ),
  });
  if (Option.isNone(storedInvite)) {
    return Option.none<UsableInvite>();
  }

  const invite = storedInvite.value;
  const creator = yield* loadAccess(db, invite.createdById);
  const roles = Array.map(invite.inviteRoles, ({ role }) => roleGrantOf(role));
  if (Option.isSome(inviteBlock(creator, roles))) {
    return Option.none<UsableInvite>();
  }

  return Option.some<UsableInvite>({
    id: invite.id,
    expiresAt: invite.expiresAt,
    roleIds: Array.map(invite.inviteRoles, ({ role }) => role.id),
  });
});

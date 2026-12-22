import type { RoleId } from "@cs-grenade/contracts/access";

import { Array, Effect, Option, Schema } from "effect";

import { UserId } from "@cs-grenade/contracts/auth";
import { InviteId } from "@cs-grenade/contracts/invites";

import { can, canGiveRoleByInvite } from "../access/access.ts";
import { loadAccess, type QueryRunner } from "../access/load.ts";
import { GrantedRole, roleGrant } from "../access/stored-role.ts";
import { query } from "../database.ts";
import { zql } from "../schema.ts";
import { syncOperation } from "../telemetry-names.ts";

const StoredInvite = Schema.Struct({
  id: InviteId,
  createdById: UserId,
  expiresAt: Schema.NullOr(Schema.Finite),
  inviteRoles: Schema.Array(Schema.Struct({ role: GrantedRole })),
});

export interface UsableInvite {
  readonly id: InviteId;
  readonly expiresAt: number | null;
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
  if (!can(creator, "invite.create")) {
    return Option.none<UsableInvite>();
  }

  const roles = Array.map(invite.inviteRoles, ({ role }) => roleGrant(role));
  const givable = Array.every(roles, (role) => canGiveRoleByInvite(creator, role));
  if (!givable) {
    return Option.none<UsableInvite>();
  }

  return Option.some<UsableInvite>({
    id: invite.id,
    expiresAt: invite.expiresAt,
    roleIds: Array.map(roles, (role) => role.id),
  });
});

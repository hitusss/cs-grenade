import * as Effect from "effect/Effect";

import { can, canGiveRoleByInvite, permissionsOf } from "../access/access.ts";
import { loadAccess, type QueryRunner } from "../access/load.ts";
import { query } from "../errors.ts";
import { zql } from "../schema.ts";

export interface UsableInvite {
  readonly id: string;
  readonly expiresAt: number | null;
  readonly roleIds: ReadonlyArray<string>;
}

export const findUsableInvite = Effect.fn("Invites.findUsable")(function* (
  db: QueryRunner,
  inviteId: string,
  now: number,
) {
  const invite = yield* query("Invites.lookup", () =>
    db.run(
      zql.invite
        .where("id", inviteId)
        .where((row) => row.or(row.cmp("expiresAt", "IS", null), row.cmp("expiresAt", ">", now)))
        .related("inviteRoles", (inviteRole) =>
          inviteRole.related("role", (role) => role.related("rolePermissions")),
        )
        .one(),
    ),
  );
  if (invite === undefined) return undefined;
  const creator = yield* loadAccess(db, invite.createdById);
  if (!can(creator, "invite.create")) return undefined;
  const roles = invite.inviteRoles.flatMap((inviteRole) => inviteRole.role ?? []);
  const givable = roles.every((role) =>
    canGiveRoleByInvite(creator, { ...role, permissions: permissionsOf(role) }),
  );
  if (!givable) return undefined;
  return {
    id: invite.id,
    expiresAt: invite.expiresAt,
    roleIds: roles.map((role) => role.id),
  } satisfies UsableInvite;
});

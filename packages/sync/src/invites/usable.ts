import { can, canGiveRoleByInvite, permissionsOf } from "../access/access.ts";
import { loadAccess, type QueryRunner } from "../access/load.ts";
import { zql } from "../schema.ts";

export interface UsableInvite {
  readonly id: string;
  readonly expiresAt: number | null;
  readonly roleIds: ReadonlyArray<string>;
}

/**
 * An Invite works while it hasn't expired and its creator could still create
 * it: they hold Create Invites and could give every Role it grants.
 */
export const findUsableInvite = async (
  db: QueryRunner,
  inviteId: string,
  now: number,
): Promise<UsableInvite | undefined> => {
  const invite = await db.run(
    zql.invite
      .where("id", inviteId)
      .where(({ cmp, or }) => or(cmp("expiresAt", "IS", null), cmp("expiresAt", ">", now)))
      .related("inviteRoles", (inviteRole) =>
        inviteRole.related("role", (role) => role.related("rolePermissions")),
      )
      .one(),
  );
  if (invite === undefined) return undefined;
  const creator = await loadAccess(db, invite.createdById);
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
  };
};

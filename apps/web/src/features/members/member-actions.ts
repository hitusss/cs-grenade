import type { MutationWorkflow } from "@/features/sync/mutation";

import {
  canGiveRole,
  canRemoveMember,
  canTakeRole,
  mutators,
  permissionsOf,
  rankOf,
  type Access,
  type Role,
  type RolePermission,
} from "@cs-grenade/sync";

export interface Confirmation {
  readonly kind: "remove" | "transfer";
  readonly userId: string;
  readonly name: string;
}

export const confirmMemberChange =
  ({ kind, userId }: Confirmation): MutationWorkflow =>
  (submit) =>
    submit(
      kind === "remove"
        ? mutators.members.remove({ userId })
        : mutators.ownership.transfer({ userId }),
    );

export function memberActions(
  access: Access,
  ownerID: string | undefined,
  member: {
    readonly id: string;
    readonly memberRoles: ReadonlyArray<{ readonly role: Role | undefined }>;
  },
  roles: ReadonlyArray<Role & { readonly rolePermissions: ReadonlyArray<RolePermission> }>,
) {
  const userId = member.id;
  const memberRoles = member.memberRoles
    .flatMap(({ role }) => role ?? [])
    .sort((a, b) => b.rank - a.rank);
  const isOwner = userId === ownerID;
  const rank = {
    userID: userId,
    isOwner,
    rank: isOwner ? Number.POSITIVE_INFINITY : rankOf(memberRoles),
  };
  const held = new Set(memberRoles.map((role) => role.id));
  return {
    isOwner,
    removable: canRemoveMember(access, rank),
    transferable: access.isOwner && userId !== access.userID,
    memberRoles,
    assignable: roles.filter(
      (role) =>
        !held.has(role.id) &&
        canGiveRole(access, rank, { ...role, permissions: permissionsOf(role) }),
    ),
    canTake: (role: Role) => canTakeRole(access, rank, role),
    give:
      (roleId: string): MutationWorkflow =>
      (submit) =>
        submit(mutators.members.addRole({ userId, roleId })),
    take:
      (roleId: string): MutationWorkflow =>
      (submit) =>
        submit(mutators.members.removeRole({ userId, roleId })),
  };
}

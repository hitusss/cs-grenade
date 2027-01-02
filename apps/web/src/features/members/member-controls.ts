import type { Access, Role, RoleWithPermissions } from "@cs-grenade/sync";

import { Array, Option } from "effect";

import {
  canGiveRole,
  canRemoveMember,
  canTakeRole,
  memberRankOf,
  roleGrantOf,
} from "@cs-grenade/sync";

import { assignedRolesOf } from "@/features/roles/assigned-roles";

export const memberControlsOf = (
  access: Access,
  {
    ownerId,
    member,
    roles,
  }: {
    readonly ownerId: Option.Option<string>;
    readonly member: {
      readonly id: string;
      readonly memberRoles: ReadonlyArray<{ readonly role: Role | undefined }>;
    };
    readonly roles: ReadonlyArray<RoleWithPermissions>;
  },
) => {
  const memberRoles = assignedRolesOf(member.memberRoles);
  const isOwner = Option.contains(ownerId, member.id);
  const rank = memberRankOf({ userId: member.id, isOwner, roles: memberRoles });
  const held = new globalThis.Set(Array.map(memberRoles, (role) => role.id));

  return {
    isOwner,
    canRemoveMember: canRemoveMember(access, rank),
    canTransferOwnership: access.isOwner && member.id !== access.userId,
    memberRoles,
    assignable: Array.filter(
      roles,
      (role) =>
        !held.has(role.id) && canGiveRole(access, { member: rank, role: roleGrantOf(role) }),
    ),
    canTakeRole: (role: Role) => canTakeRole(access, { member: rank, role }),
  };
};

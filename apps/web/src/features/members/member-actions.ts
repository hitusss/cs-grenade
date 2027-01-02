import type { Access, Role, RoleWithPermissions } from "@cs-grenade/sync";
import type { MutationWorkflow } from "@/features/sync/mutation";

import { Array, Option, Schema } from "effect";

import {
  canGiveRole,
  canRemoveMember,
  canTakeRole,
  memberRankOf,
  mutators,
  roleGrantOf,
} from "@cs-grenade/sync";

import { assignedRolesOf } from "@/features/roles/assigned-roles";

const memberChange = { userId: Schema.String, name: Schema.String };

export const Confirmation = Schema.TaggedUnion({ Remove: memberChange, Transfer: memberChange });
export type Confirmation = typeof Confirmation.Type;

export const confirmMemberChange =
  (confirmation: Confirmation): MutationWorkflow =>
  (submit) =>
    Confirmation.match(confirmation, {
      Remove: ({ userId }) => submit(mutators.members.remove({ userId })),
      Transfer: ({ userId }) => submit(mutators.ownership.transfer({ userId })),
    });

export const memberActionsOf = (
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
  const userId = member.id;
  const memberRoles = assignedRolesOf(member.memberRoles);
  const isOwner = Option.contains(ownerId, userId);

  const rank = memberRankOf({ userId, isOwner, roles: memberRoles });

  const held = new globalThis.Set(Array.map(memberRoles, (role) => role.id));

  return {
    isOwner,
    canRemoveMember: canRemoveMember(access, rank),
    canTransferOwnership: access.isOwner && userId !== access.userId,
    memberRoles,
    assignable: Array.filter(
      roles,
      (role) =>
        !held.has(role.id) && canGiveRole(access, { member: rank, role: roleGrantOf(role) }),
    ),
    canTakeRole: (role: Role) => canTakeRole(access, { member: rank, role }),
    giveRole:
      (roleId: string): MutationWorkflow =>
      (submit) =>
        submit(mutators.members.addRole({ userId, roleId })),
    takeRole:
      (roleId: string): MutationWorkflow =>
      (submit) =>
        submit(mutators.members.removeRole({ userId, roleId })),
  };
};

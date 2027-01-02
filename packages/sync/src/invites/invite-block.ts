import type { Access, RoleGrant } from "../access/access.ts";

import { Array, Option, Schema } from "effect";

import { everyoneRoleId } from "@cs-grenade/contracts/roles";

import { can, holdsPermissionsOf, outranksRole } from "../access/access.ts";

export const InviteBlock = Schema.TaggedUnion({
  CannotCreateInvites: {},
  CannotGiveRoles: {},
});
export type InviteBlock = typeof InviteBlock.Type;

export const canGiveRoleByInvite = (access: Access, role: RoleGrant): boolean =>
  can(access, "member.update") &&
  role.id !== everyoneRoleId &&
  outranksRole(access, role) &&
  holdsPermissionsOf(access, role);

export const inviteBlockOf = (
  creator: Access,
  roles: ReadonlyArray<RoleGrant>,
): Option.Option<InviteBlock> => {
  if (!can(creator, "invite.create")) {
    return Option.some(InviteBlock.cases.CannotCreateInvites.make({}));
  }

  return Array.every(roles, (role) => canGiveRoleByInvite(creator, role))
    ? Option.none()
    : Option.some(InviteBlock.cases.CannotGiveRoles.make({}));
};

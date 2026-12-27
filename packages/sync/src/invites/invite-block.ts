import { Array, Option, Schema } from "effect";

import { can, canGiveRoleByInvite, type Access, type RoleGrant } from "../access/access.ts";

export const InviteBlock = Schema.TaggedUnion({
  CannotCreateInvites: {},
  CannotGiveRoles: {},
});
export type InviteBlock = typeof InviteBlock.Type;

export const inviteBlock = (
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

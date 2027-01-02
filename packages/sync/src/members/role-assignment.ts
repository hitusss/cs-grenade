import type { Access, MemberRank, RankedRole, RoleGrant } from "../access/access.ts";

import { Option } from "effect";

import { everyoneRoleId } from "@cs-grenade/contracts/roles";

import { can, holdsPermissionsOf, outranksMember, outranksRole } from "../access/access.ts";
import { RoleChangeBlock, RoleGrantBlock } from "./rejections.ts";

export const roleChangeBlockOf = (
  access: Access,
  { member, role }: { readonly member: MemberRank; readonly role: RankedRole },
): Option.Option<RoleChangeBlock> => {
  if (role.id === everyoneRoleId) {
    return Option.some(RoleChangeBlock.cases.EveryoneRole.make({}));
  }

  if (!outranksRole(access, role)) {
    return Option.some(RoleChangeBlock.cases.RoleTooHigh.make({}));
  }

  if (member.userId !== access.userId && !outranksMember(access, member)) {
    return Option.some(
      member.isOwner
        ? RoleChangeBlock.cases.Owner.make({})
        : RoleChangeBlock.cases.MemberTooHigh.make({}),
    );
  }

  return Option.none();
};

export const roleGrantBlockOf = (
  access: Access,
  assignment: { readonly member: MemberRank; readonly role: RoleGrant },
): Option.Option<RoleGrantBlock> =>
  Option.orElse(roleChangeBlockOf(access, assignment), () =>
    holdsPermissionsOf(access, assignment.role)
      ? Option.none()
      : Option.some(RoleGrantBlock.cases.MissingPermissions.make({})),
  );

export const canTakeRole = (
  access: Access,
  assignment: { readonly member: MemberRank; readonly role: RankedRole },
): boolean => can(access, "member.update") && Option.isNone(roleChangeBlockOf(access, assignment));

export const canGiveRole = (
  access: Access,
  assignment: { readonly member: MemberRank; readonly role: RoleGrant },
): boolean => can(access, "member.update") && Option.isNone(roleGrantBlockOf(access, assignment));

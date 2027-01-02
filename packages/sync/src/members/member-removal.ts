import type { Access, MemberRank } from "../access/access.ts";

import { Option } from "effect";

import { can, outranksMember } from "../access/access.ts";
import { MemberRemovalBlock } from "./rejections.ts";

export const memberRemovalBlockOf = (
  access: Access,
  member: MemberRank,
): Option.Option<MemberRemovalBlock> => {
  if (member.isOwner) {
    return Option.some(MemberRemovalBlock.cases.Owner.make({}));
  }

  if (member.userId === access.userId) {
    return Option.some(MemberRemovalBlock.cases.Self.make({}));
  }

  if (!outranksMember(access, member)) {
    return Option.some(MemberRemovalBlock.cases.MemberTooHigh.make({}));
  }

  return Option.none();
};

export const canRemoveMember = (access: Access, member: MemberRank): boolean =>
  can(access, "member.delete") && Option.isNone(memberRemovalBlockOf(access, member));

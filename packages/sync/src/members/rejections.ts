import { Schema } from "effect";

const roleChangeBlocks = {
  EveryoneRole: {},
  RoleTooHigh: {},
  MemberTooHigh: {},
  Owner: {},
};

export const RoleChangeBlock = Schema.TaggedUnion(roleChangeBlocks);
export type RoleChangeBlock = typeof RoleChangeBlock.Type;

export const RoleGrantBlock = Schema.TaggedUnion({ ...roleChangeBlocks, MissingPermissions: {} });
export type RoleGrantBlock = typeof RoleGrantBlock.Type;

export const MemberRemovalBlock = Schema.TaggedUnion({ Self: {}, Owner: {}, MemberTooHigh: {} });
export type MemberRemovalBlock = typeof MemberRemovalBlock.Type;

const memberRole = { userId: Schema.String, roleId: Schema.String };

export const memberRejections = {
  CannotManageRoles: memberRole,
  CannotGiveRole: {
    ...memberRole,
    block: Schema.optionalKey(RoleGrantBlock),
  },
  CannotTakeRole: {
    ...memberRole,
    block: Schema.optionalKey(RoleChangeBlock),
  },
  CannotRemoveMembers: { userId: Schema.String },
  ProtectedMember: {
    userId: Schema.String,
    block: Schema.optionalKey(MemberRemovalBlock),
  },
  MissingMember: { userId: Schema.String },
};

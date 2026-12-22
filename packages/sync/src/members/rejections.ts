import { Schema } from "effect";

const roleChangeBlocks = {
  EveryoneRole: {},
  RoleTooHigh: {},
  MemberTooHigh: {},
  Owner: {},
};

const memberRole = { userId: Schema.String, roleId: Schema.String };

export const memberRejections = {
  CannotManageRoles: memberRole,
  CannotGiveRole: {
    ...memberRole,
    block: Schema.optionalKey(Schema.TaggedUnion({ ...roleChangeBlocks, MissingPermissions: {} })),
  },
  CannotTakeRole: {
    ...memberRole,
    block: Schema.optionalKey(Schema.TaggedUnion(roleChangeBlocks)),
  },
  CannotRemoveMembers: { userId: Schema.String },
  ProtectedMember: {
    userId: Schema.String,
    block: Schema.optionalKey(Schema.TaggedUnion({ Self: {}, Owner: {}, MemberTooHigh: {} })),
  },
  MissingMember: { userId: Schema.String },
};

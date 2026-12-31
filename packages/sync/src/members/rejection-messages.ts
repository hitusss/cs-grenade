import type { RejectionMessages } from "../rejection-message.ts";

import { MemberRemovalBlock, RoleChangeBlock, RoleGrantBlock } from "./rejections.ts";

const roleChangeMessages = {
  EveryoneRole: () =>
    "The @everyone Role is automatic and can't be changed for one Member. Choose another Role and try again.",
  RoleTooHigh: () =>
    "The Role can't be assigned or removed because it is at or above your highest Role. Choose a lower Role and try again.",
  MemberTooHigh: () =>
    "The Member's Roles can't be changed because their highest Role is at or above yours. Choose a Member below you and try again.",
  Owner: () =>
    "The Owner's Roles can't be changed by another Member. Choose another Member and try again.",
};

export const memberRejectionMessages = {
  CannotManageRoles: () =>
    "You can't change the Roles of Members. Ask the Owner to review your Permissions.",
  CannotGiveRole: ({ block }) =>
    RoleGrantBlock.match(block, {
      ...roleChangeMessages,
      MissingPermissions: () =>
        "The Role grants Permissions you don't have. Choose a Role with only Permissions you hold and try again.",
    }),
  CannotTakeRole: ({ block }) => RoleChangeBlock.match(block, roleChangeMessages),
  CannotRemoveMembers: () => "You can't remove Members. Ask the Owner to review your Permissions.",
  ProtectedMember: ({ block }) =>
    MemberRemovalBlock.match(block, {
      Owner: () => "The Owner can't be removed. Choose another Member and try again.",
      Self: () => "Members can't remove themselves. Choose another Member and try again.",
      MemberTooHigh: () =>
        "The Member can't be removed because their highest Role is at or above yours. Choose a Member below you and try again.",
    }),
  MissingMember: () =>
    "That Member no longer exists. Refresh the list and choose an existing Member.",
} satisfies Partial<RejectionMessages>;

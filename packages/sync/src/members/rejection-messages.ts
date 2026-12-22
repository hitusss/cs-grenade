import type { RejectionMessages } from "../rejection-message.ts";

const roleChangeMessages = {
  EveryoneRole:
    "The @everyone Role is automatic and cannot be changed for one Member. Choose another Role and try again.",
  RoleTooHigh:
    "The Role cannot be assigned or removed because it is at or above your highest Role. Choose a lower Role and try again.",
  MemberTooHigh:
    "The Member's Roles cannot be changed because their highest Role is at or above yours. Choose a Member below you and try again.",
  Owner:
    "The Owner's Roles cannot be changed by another Member. Choose another Member and try again.",
};

export const memberRejectionMessages = {
  CannotManageRoles: () =>
    "Your Roles do not grant Permission to manage Member Roles. Check your Roles with the Owner before trying again.",
  CannotGiveRole: ({ block }) => {
    if (block === undefined) {
      return "The Role cannot be given to this Member under your current Permissions and Role order. Review the Member's Roles and your own before trying again.";
    }
    if (block._tag === "MissingPermissions") {
      return "The Role grants Permissions you do not have. Choose a Role with only Permissions you hold and try again.";
    }
    return roleChangeMessages[block._tag];
  },
  CannotTakeRole: ({ block }) =>
    block === undefined
      ? "The Role cannot be taken from this Member under the current Role order. Review the Member's Roles and your own before trying again."
      : roleChangeMessages[block._tag],
  CannotRemoveMembers: () =>
    "Your Roles do not grant Permission to remove Members. Check your Roles with the Owner before trying again.",
  ProtectedMember: ({ block }) => {
    switch (block?._tag) {
      case "Owner":
        return "The Owner cannot be removed. Choose another Member and try again.";
      case "Self":
        return "Members cannot remove themselves. Choose another Member and try again.";
      case "MemberTooHigh":
        return "The Member cannot be removed because their highest Role is at or above yours. Choose a Member below you and try again.";
      case undefined:
        return "You can only remove Members below your highest Role, and never the Owner. Choose a Member below you and try again.";
    }
  },
  MissingMember: () =>
    "That Member no longer exists. Refresh the list and choose an existing Member.",
} satisfies Partial<RejectionMessages>;

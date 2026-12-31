import type { RejectionMessages } from "../rejection-message.ts";

export const inviteRejectionMessages = {
  CannotCreateInvite: () => "You can't create Invites. Ask the Owner to review your Permissions.",
  CannotRevokeInvite: () =>
    "You can't revoke this Invite, so its link still works. Ask the Owner to review your Permissions.",
  CannotGrantInviteRoles: () =>
    "You can't give Roles to new Members. Create the Invite without Roles.",
  MissingInviteRoles: () =>
    "One or more Roles on the Invite no longer exist. Refresh the Roles and try again.",
  InvalidInviteRoles: () =>
    "The Invite includes a Role you cannot give. Choose Roles below your highest Role that grant only Permissions you have, then try again.",
  DuplicateInvite: () =>
    "An Invite with this ID already exists. Check Invites for the saved Invite before trying again.",
} satisfies Partial<RejectionMessages>;

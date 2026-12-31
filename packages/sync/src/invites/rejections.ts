import { Schema } from "effect";

const inviteRoles = { inviteId: Schema.String, roleIds: Schema.Array(Schema.String) };

export const inviteRejections = {
  CannotCreateInvite: { inviteId: Schema.String },
  CannotRevokeInvite: { inviteId: Schema.String },
  CannotGrantInviteRoles: inviteRoles,
  MissingInviteRoles: inviteRoles,
  InvalidInviteRoles: inviteRoles,
  DuplicateInvite: { inviteId: Schema.String },
};

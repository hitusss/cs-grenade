import { can, type Access } from "@cs-grenade/sync";

export const canOpenMembers = (access: Access) => can(access, "member.read");

export const canOpenRoles = (access: Access) => can(access, "role.read");

export const canOpenInvites = (access: Access) =>
  can(access, "invite.read") || can(access, "invite.create");

import { Schema } from "effect";

const memberPermissions = ["member.read", "member.update", "member.delete"] as const;

const rolePermissions = ["role.read", "role.create", "role.update", "role.delete"] as const;

const invitePermissions = ["invite.read", "invite.create", "invite.delete"] as const;

const mapPermissions = ["map.read", "map.create", "map.update", "map.delete"] as const;

const grenadeLineupPermissions = [
  "grenadeLineup.read",
  "grenadeLineup.create",
  "grenadeLineup.update",
  "grenadeLineup.delete",
] as const;

const tacticPermissions = [
  "tactic.read",
  "tactic.create",
  "tactic.update",
  "tactic.delete",
] as const;

export const permissions = [
  "administrator",
  ...memberPermissions,
  ...rolePermissions,
  ...invitePermissions,
  ...mapPermissions,
  ...grenadeLineupPermissions,
  ...tacticPermissions,
] as const;

export const Permission = Schema.Literals(permissions);
export type Permission = typeof Permission.Type;

export const PermissionChanges = Schema.Struct({
  added: Schema.Array(Permission),
  removed: Schema.Array(Permission),
});
export type PermissionChanges = typeof PermissionChanges.Type;

export const instanceId = "instance";

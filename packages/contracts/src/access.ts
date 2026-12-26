import { Array, Schema } from "effect";

import { ClientChosenId } from "./client-chosen-id.ts";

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

export const RoleId = ClientChosenId.pipe(Schema.brand("RoleId"));
export type RoleId = typeof RoleId.Type;

export const RoleName = Schema.String.check(Schema.isTrimmed(), Schema.isBetweenLength(1, 100));
export const RoleColor = Schema.NullOr(Schema.String.check(Schema.isPattern(/^#[0-9a-f]{6}$/)));
export type RoleColor = typeof RoleColor.Type;

export const everyoneRoleId = RoleId.make("everyone");
export const everyoneRoleName = "@everyone";
export const everyoneRoleRank = 0;

export const RoleIdsHighestFirst = Schema.Array(RoleId);
export type RoleIdsHighestFirst = typeof RoleIdsHighestFirst.Type;

export const ranksOf = (order: RoleIdsHighestFirst) =>
  Array.map(order, (id, index) => ({ id, rank: everyoneRoleRank + order.length - index }));

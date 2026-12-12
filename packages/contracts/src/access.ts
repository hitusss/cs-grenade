import * as Schema from "effect/Schema";

export const permissions = [
  "administrator",
  "member.read",
  "member.update",
  "member.delete",
  "role.read",
  "role.create",
  "role.update",
  "role.delete",
  "invite.read",
  "invite.create",
  "invite.delete",
  "map.read",
  "map.create",
  "map.update",
  "map.delete",
  "grenadeLineup.read",
  "grenadeLineup.create",
  "grenadeLineup.update",
  "grenadeLineup.delete",
] as const;

export const Permission = Schema.Literals(permissions);
export type Permission = typeof Permission.Type;

export const everyoneRoleId = "everyone";
export const everyoneRoleName = "@everyone";
export const everyoneRoleRank = 0;

export const RoleIdsHighestFirst = Schema.Array(Schema.String);
export type RoleIdsHighestFirst = typeof RoleIdsHighestFirst.Type;

export const ranksOf = (order: RoleIdsHighestFirst) =>
  order.map((id, index) => ({ id, rank: everyoneRoleRank + order.length - index }));

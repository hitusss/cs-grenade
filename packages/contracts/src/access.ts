import { Schema } from "effect";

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
  "tactic.read",
  "tactic.create",
  "tactic.update",
  "tactic.delete",
] as const;

export const Permission = Schema.Literals(permissions);
export type Permission = typeof Permission.Type;

export const RoleId = Schema.String.check(Schema.isNonEmpty()).pipe(Schema.brand("RoleId"));
export type RoleId = typeof RoleId.Type;

export const everyoneRoleId = RoleId.make("everyone");
export const everyoneRoleName = "@everyone";
export const everyoneRoleRank = 0;

export const RoleIdsHighestFirst = Schema.Array(RoleId);
export type RoleIdsHighestFirst = typeof RoleIdsHighestFirst.Type;

export const ranksOf = (order: RoleIdsHighestFirst) =>
  order.map((id, index) => ({ id, rank: everyoneRoleRank + order.length - index }));

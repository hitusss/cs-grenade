import { Array, Schema } from "effect";

import { ClientChosenId } from "./client-chosen-id.ts";
import { HexColor } from "./hex-color.ts";
import { trimmedText } from "./trimmed-text.ts";

export const RoleId = ClientChosenId.pipe(Schema.brand("RoleId"));
export type RoleId = typeof RoleId.Type;

export const maxRoleNameLength = 100;
export const RoleName = trimmedText(maxRoleNameLength);

export const RoleColor = Schema.NullOr(HexColor);
export type RoleColor = typeof RoleColor.Type;

export const everyoneRoleId = RoleId.make("everyone");
export const everyoneRoleName = "@everyone";
export const everyoneRoleRank = 0;

export const RoleIdsHighestFirst = Schema.Array(RoleId);
export type RoleIdsHighestFirst = typeof RoleIdsHighestFirst.Type;

export const ranksOf = (order: RoleIdsHighestFirst) =>
  Array.map(order, (id, index) => ({ id, rank: everyoneRoleRank + order.length - index }));

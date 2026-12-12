import type { Permission } from "@cs-grenade/contracts/access";
import type { SyncContext } from "../context.ts";

import { zql } from "../schema.ts";
import { can } from "./access.ts";

export const readable = (ctx: SyncContext, ...anyOf: ReadonlyArray<Permission>): boolean =>
  ctx.location === "client" || anyOf.some((permission) => can(ctx.access, permission));

/**
 * Matches no rows, since primary keys are never null. (An empty `or()` would
 * too, but it compiles to invalid SQL when a query runs against Postgres.)
 */
export const nothing = {
  role: () => zql.role.where("id", "IS", null),
  user: () => zql.user.where("id", "IS", null),
  map: () => zql.map.where("id", "IS", null),
  landingSpot: () => zql.landingSpot.where("id", "IS", null),
  grenadeLineup: () => zql.grenadeLineup.where("id", "IS", null),
};

import type { Permission } from "@cs-grenade/contracts/access";
import type { SyncContext } from "../context.ts";

import { zql } from "../schema.ts";
import { can } from "./access.ts";

export const readable = (ctx: SyncContext, permission: Permission): boolean =>
  ctx.location === "client" || can(ctx.access, permission);

// Zero compiles an empty `or()` to invalid SQL.
export const nothing = {
  tactic: () => zql.tactic.where("id", "IS", null),
  role: () => zql.role.where("id", "IS", null),
  invite: () => zql.invite.where("id", "IS", null),
  user: () => zql.user.where("id", "IS", null),
  map: () => zql.map.where("id", "IS", null),
  landingSpot: () => zql.landingSpot.where("id", "IS", null),
  grenadeLineup: () => zql.grenadeLineup.where("id", "IS", null),
};

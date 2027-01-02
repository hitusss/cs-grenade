import type { RoleId, RoleIdsHighestFirst } from "@cs-grenade/contracts/access";
import type { Access, RankedRole } from "../access/access.ts";

import { Array, Order, Result } from "effect";

import { ranksOf } from "@cs-grenade/contracts/access";

import { outranksRole } from "../access/access.ts";
import { Rejection } from "../rejection.ts";

export const reorderRoles = (
  access: Access,
  {
    current,
    order,
  }: {
    readonly current: ReadonlyArray<RankedRole>;
    readonly order: RoleIdsHighestFirst;
  },
): Result.Result<ReadonlyArray<{ readonly id: RoleId; readonly rank: number }>, Rejection> => {
  const ranked = Array.sortWith(current, (role) => role.rank, Order.flip(Order.Number));
  const known = new globalThis.Set(Array.map(ranked, (role) => role.id));
  const sameRoles =
    ranked.length === order.length &&
    new globalThis.Set(order).size === order.length &&
    Array.every(order, (id) => known.has(id));
  if (!sameRoles) {
    return Result.fail(Rejection.cases.StaleRoles.make({}));
  }

  const fixed = Array.every(
    ranked,
    (role, index) => outranksRole(access, role) || order[index] === role.id,
  );
  if (!fixed) {
    return Result.fail(Rejection.cases.RoleTooHighToMove.make({}));
  }

  return Result.succeed(ranksOf(order));
};

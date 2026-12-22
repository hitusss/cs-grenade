import type { Access, RankedRole } from "../access/access.ts";

import { Array, Data, Order, pipe } from "effect";

import {
  everyoneRoleId,
  ranksOf,
  type RoleId,
  type RoleIdsHighestFirst,
} from "@cs-grenade/contracts/access";

import { can, outranksRole } from "../access/access.ts";

export type Reorder = Data.TaggedEnum<{
  Reordered: { readonly ranks: ReadonlyArray<{ id: RoleId; rank: number }> };
  NotAllowed: {};
  OutOfDate: {};
  MovesHigherRole: {};
}>;
export const Reorder = Data.taggedEnum<Reorder>();

export const reorderRoles = (
  access: Access,
  {
    current,
    order,
  }: {
    readonly current: ReadonlyArray<RankedRole>;
    readonly order: RoleIdsHighestFirst;
  },
): Reorder => {
  if (!can(access, "role.update")) {
    return Reorder.NotAllowed();
  }

  const ranked = pipe(
    current,
    Array.filter((role) => role.id !== everyoneRoleId),
    Array.sortWith((role) => role.rank, Order.flip(Order.Number)),
  );
  const known = new globalThis.Set(Array.map(ranked, (role) => role.id));
  const sameRoles =
    ranked.length === order.length &&
    new globalThis.Set(order).size === order.length &&
    Array.every(order, (id) => known.has(id));
  if (!sameRoles) {
    return Reorder.OutOfDate();
  }

  const fixed = Array.every(
    ranked,
    (role, index) => outranksRole(access, role) || order[index] === role.id,
  );
  if (!fixed) {
    return Reorder.MovesHigherRole();
  }

  return Reorder.Reordered({ ranks: ranksOf(order) });
};

import type { Edge } from "@atlaskit/pragmatic-drag-and-drop-hitbox/types";

import { reorderWithEdge } from "@atlaskit/pragmatic-drag-and-drop-hitbox/util/reorder-with-edge";
import { Array, Equal, Option, pipe } from "effect";

import { type RoleId, type RoleIdsHighestFirst } from "@cs-grenade/contracts/access";

export const moveRole = (
  order: RoleIdsHighestFirst,
  { index, by }: { readonly index: number; readonly by: -1 | 1 },
): RoleIdsHighestFirst => {
  const roleId = Array.get(order, index);
  if (Option.isNone(roleId)) {
    return order;
  }

  return pipe(
    order,
    Array.remove(index),
    Array.insertAt(index + by, roleId.value),
    Option.getOrElse(() => order),
  );
};

export const dropRole = (
  order: RoleIdsHighestFirst,
  {
    dragged,
    target,
    edge,
  }: { readonly dragged: RoleId; readonly target: RoleId; readonly edge: Option.Option<Edge> },
): Option.Option<RoleIdsHighestFirst> =>
  Option.gen(function* () {
    const startIndex = yield* Array.findFirstIndex(order, (roleId) => roleId === dragged);
    const indexOfTarget = yield* Array.findFirstIndex(order, (roleId) => roleId === target);
    const nextOrder: RoleIdsHighestFirst = reorderWithEdge({
      list: [...order],
      startIndex,
      indexOfTarget,
      closestEdgeOfTarget: Option.getOrNull(edge),
      axis: "vertical",
    });

    return yield* Equal.equals(nextOrder, order) ? Option.none() : Option.some(nextOrder);
  });

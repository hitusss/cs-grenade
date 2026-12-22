import type { ThrowPosition } from "@cs-grenade/contracts/grenade-lineups";

import { Array, Option } from "effect";

import { RadarId } from "@cs-grenade/contracts/maps";

export const throwPositionOf = (grenadeLineup: {
  readonly throwRadarId: string;
  readonly throwX: number;
  readonly throwY: number;
}): ThrowPosition => ({
  radarId: RadarId.make(grenadeLineup.throwRadarId),
  x: grenadeLineup.throwX,
  y: grenadeLineup.throwY,
});

const samePlace = 0.008;

export const groupByThrowPosition = <
  T extends { readonly throwX: number; readonly throwY: number },
>(
  grenadeLineups: ReadonlyArray<T>,
): ReadonlyArray<readonly [T, ...T[]]> => {
  return Array.reduce(grenadeLineups, Array.empty<[T, ...T[]]>(), (groups, grenadeLineup) => {
    const group = Array.findFirst(
      groups,
      ([first]) =>
        Math.hypot(first.throwX - grenadeLineup.throwX, first.throwY - grenadeLineup.throwY) <=
        samePlace,
    );

    if (Option.isSome(group)) {
      group.value.push(grenadeLineup);
    } else {
      groups.push([grenadeLineup]);
    }

    return groups;
  });
};

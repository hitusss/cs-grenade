import type { Side } from "@cs-grenade/contracts/sides";

import { Option } from "effect";

export const matchesSide = ({
  filter,
  side,
}: {
  readonly filter: Side;
  readonly side: Side;
}): boolean => filter === "any" || side === "any" || side === filter;

export const activeSideOf = (filter: Side): Option.Option<Side> =>
  Option.liftPredicate(filter, (side) => side !== "any");

import type { Side } from "@cs-grenade/contracts/sides";

export const matchesSide = ({
  filter,
  side,
}: {
  readonly filter: Side;
  readonly side: Side;
}): boolean => filter === "any" || side === "any" || side === filter;

export const sideFilterValue = (side: Side): string => (side === "any" ? "" : side);

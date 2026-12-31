import type { MouseButton, Movement } from "@cs-grenade/contracts/grenade-lineups";

import { formatNumber } from "@/lib/format-number";

export const mouseButtonLabels: globalThis.Record<MouseButton, string> = {
  left: "Left",
  right: "Right",
  both: "Left + Right",
};

export const movementLabels: globalThis.Record<Movement, string> = {
  standing: "Standing",
  crouching: "Crouching",
  walking: "Walking",
  running: "Running",
  other: "Other",
};

export const formatMovement = (grenadeLineup: {
  readonly movement: Movement;
  readonly otherMovement: string | null;
}): string =>
  grenadeLineup.movement === "other" && grenadeLineup.otherMovement !== null
    ? grenadeLineup.otherMovement
    : movementLabels[grenadeLineup.movement];

export const formatGrenadeLineupCount = (count: number) =>
  count === 1 ? "1 Grenade Lineup" : `${count} Grenade Lineups`;

export const formatLandingSpot = ({
  name,
  grenadeLineups,
}: {
  readonly name: string;
  readonly grenadeLineups: ReadonlyArray<unknown>;
}) => `${name}, ${formatGrenadeLineupCount(grenadeLineups.length)}`;

export const formatAirTime = (seconds: number): string => {
  const roundedSeconds = globalThis.Number(seconds.toFixed(1));

  return roundedSeconds === 0 ? "<0.1 s" : `${formatNumber(roundedSeconds)} s`;
};

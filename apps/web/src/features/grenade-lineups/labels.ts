import type { MouseButton, Movement } from "@cs-grenade/contracts/grenade-lineups";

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

export const movementOf = (grenadeLineup: {
  readonly movement: Movement;
  readonly otherMovement: string | null;
}): string =>
  grenadeLineup.movement === "other" && grenadeLineup.otherMovement !== null
    ? grenadeLineup.otherMovement
    : movementLabels[grenadeLineup.movement];

export const grenadeLineupCount = (count: number) =>
  count === 1 ? "1 Grenade Lineup" : `${count} Grenade Lineups`;

export const formatAirTime = (seconds: number): string =>
  `${globalThis.Number(seconds.toFixed(1)).toLocaleString("en")} s`;

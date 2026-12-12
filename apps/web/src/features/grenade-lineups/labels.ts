import type { Grenade, MouseButton, Movement, Side } from "@cs-grenade/contracts/grenade-lineups";

export const grenadeLabels: Record<Grenade, string> = {
  smoke: "Smoke",
  flash: "Flash",
  molotov: "Molotov",
  he: "HE",
};

export const sideLabels: Record<Side, string> = {
  any: "Any",
  ct: "CT",
  t: "T",
};

export const mouseButtonLabels: Record<MouseButton, string> = {
  left: "Left",
  right: "Right",
  both: "Left + Right",
};

export const movementLabels: Record<Movement, string> = {
  standing: "Standing",
  crouching: "Crouching",
  walking: "Walking",
  running: "Running",
  other: "Other",
};

/** How the player moves, in their own words with Other. */
export const movementOf = (grenadeLineup: {
  readonly movement: Movement;
  readonly otherMovement: string | null;
}): string =>
  grenadeLineup.movement === "other" && grenadeLineup.otherMovement !== null
    ? grenadeLineup.otherMovement
    : movementLabels[grenadeLineup.movement];

/** Seconds, with one decimal at most, such as `1.5 s`. */
export const formatAirTime = (seconds: number): string =>
  `${Number(seconds.toFixed(1)).toLocaleString("en")} s`;

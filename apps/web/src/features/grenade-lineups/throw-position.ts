import type { ThrowPosition } from "@cs-grenade/contracts/grenade-lineups";

/** Where a saved Grenade Lineup is thrown from. The database keeps it in three columns. */
export const throwPositionOf = (grenadeLineup: {
  readonly throwRadarId: string;
  readonly throwX: number;
  readonly throwY: number;
}): ThrowPosition => ({
  radarId: grenadeLineup.throwRadarId,
  x: grenadeLineup.throwX,
  y: grenadeLineup.throwY,
});

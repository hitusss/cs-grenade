import type { ThrowPosition } from "@cs-grenade/contracts/grenade-lineups";

export const throwPositionOf = (grenadeLineup: {
  readonly throwRadarId: string;
  readonly throwX: number;
  readonly throwY: number;
}): ThrowPosition => ({
  radarId: grenadeLineup.throwRadarId,
  x: grenadeLineup.throwX,
  y: grenadeLineup.throwY,
});

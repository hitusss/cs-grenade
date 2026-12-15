import type { ThrowPosition } from "@cs-grenade/contracts/grenade-lineups";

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

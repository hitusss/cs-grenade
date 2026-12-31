import type { Drawings } from "@cs-grenade/contracts/drawing";

import { Array } from "effect";

export interface TacticContent {
  readonly drawings: Drawings;
  readonly grenadeLineupIds: ReadonlyArray<string>;
}

export interface AvailableTacticContentIds {
  readonly radarIds: ReadonlyArray<string>;
  readonly grenadeLineupIds: ReadonlyArray<string>;
}

export const availableTacticContentOf = (
  { drawings, grenadeLineupIds }: TacticContent,
  available: AvailableTacticContentIds,
): TacticContent => ({
  drawings: Array.filter(drawings, ({ radarId }) => Array.contains(available.radarIds, radarId)),
  grenadeLineupIds: Array.intersection(grenadeLineupIds, available.grenadeLineupIds),
});

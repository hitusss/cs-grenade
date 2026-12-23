import { Schema } from "effect";

import { Drawings } from "@cs-grenade/contracts/drawing";
import { Side } from "@cs-grenade/contracts/sides";

export const TacticDraft = Schema.Struct({
  name: Schema.String,
  mapId: Schema.String,
  side: Side,
  description: Schema.String,
  drawings: Drawings,
  grenadeLineupIds: Schema.Array(Schema.String),
});
export type TacticDraft = typeof TacticDraft.Type;

export interface SavedTactic extends TacticDraft {
  readonly id: string;
}

export interface CurrentTactic extends SavedTactic {
  readonly version: number;
}

import { Schema } from "effect";

import { Drawings } from "./drawing.ts";
import { GrenadeLineupId, Side } from "./grenade-lineups.ts";
import { MapId } from "./maps.ts";

export const TacticId = Schema.NonEmptyString.pipe(Schema.brand("TacticId"));
export const TacticName = Schema.NonEmptyString.check(Schema.isTrimmed(), Schema.isMaxLength(100));
export const Tactic = Schema.Struct({
  id: TacticId,
  mapId: MapId,
  name: TacticName,
  side: Side,
  grenadeLineupIds: Schema.Array(GrenadeLineupId).check(Schema.isMaxLength(256)),
  description: Schema.String.check(Schema.isMaxLength(20000)),
  drawings: Drawings,
});
export type Tactic = typeof Tactic.Type;

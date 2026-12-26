import { Schema } from "effect";

import { ClientChosenId } from "./client-chosen-id.ts";
import { Drawings } from "./drawing.ts";
import { GrenadeLineupId } from "./grenade-lineups.ts";
import { MapId } from "./maps.ts";
import { Side } from "./sides.ts";

export const maxTacticNameLength = 100;
export const maxTacticDescriptionLength = 20_000;
export const maxTacticGrenadeLineups = 256;

export const TacticId = ClientChosenId.pipe(Schema.brand("TacticId"));

export const TacticName = Schema.NonEmptyString.check(
  Schema.isTrimmed(),
  Schema.isMaxLength(maxTacticNameLength),
);

const LinkedGrenadeLineupIds = Schema.Array(GrenadeLineupId).check(
  Schema.isMaxLength(maxTacticGrenadeLineups),
);

const TacticDescription = Schema.String.check(Schema.isMaxLength(maxTacticDescriptionLength));

export const Tactic = Schema.Struct({
  id: TacticId,
  mapId: MapId,
  name: TacticName,
  side: Side,
  grenadeLineupIds: LinkedGrenadeLineupIds,
  description: TacticDescription,
  drawings: Drawings,
});
export type Tactic = typeof Tactic.Type;

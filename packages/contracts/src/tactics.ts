import { Schema } from "effect";

import { ClientChosenId } from "./client-chosen-id.ts";
import { Drawings } from "./drawing.ts";
import { GrenadeLineupId } from "./grenade-lineups.ts";
import { MapId } from "./maps.ts";
import { Side } from "./sides.ts";
import { trimmedText } from "./trimmed-text.ts";

export const maxTacticNameLength = 100;
export const maxTacticDescriptionLength = 20_000;
export const maxTacticGrenadeLineups = 256;

export const TacticId = ClientChosenId.pipe(Schema.brand("TacticId"));
export type TacticId = typeof TacticId.Type;

export const TacticName = trimmedText(maxTacticNameLength);

const LinkedGrenadeLineupIds = Schema.Array(GrenadeLineupId).check(
  Schema.isMaxLength(maxTacticGrenadeLineups),
);

export const TacticDescription = trimmedText(maxTacticDescriptionLength);

export const TacticDraft = Schema.Struct({
  mapId: MapId,
  name: TacticName,
  side: Side,
  grenadeLineupIds: LinkedGrenadeLineupIds,
  description: Schema.NullOr(TacticDescription),
  drawings: Drawings,
});
export type TacticDraft = typeof TacticDraft.Type;
export type EncodedTacticDraft = typeof TacticDraft.Encoded;

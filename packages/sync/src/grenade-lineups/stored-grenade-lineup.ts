import { Schema } from "effect";

import { GrenadeLineupId, LandingSpotId } from "@cs-grenade/contracts/grenade-lineups";
import { MediaId } from "@cs-grenade/contracts/media";

import { CreatorId } from "../access/creator-id.ts";

export const StoredGrenadeLineup = Schema.Struct({
  id: GrenadeLineupId,
  landingSpotId: LandingSpotId,
  createdById: CreatorId,
  videoMediaId: Schema.OptionFromNullOr(MediaId),
});
export type StoredGrenadeLineup = typeof StoredGrenadeLineup.Type;

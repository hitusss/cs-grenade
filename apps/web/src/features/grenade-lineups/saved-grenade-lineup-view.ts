import type { GrenadeLineupDraft } from "@cs-grenade/contracts/grenade-lineups";
import type { Grenade } from "@cs-grenade/contracts/grenades";
import type { Side } from "@cs-grenade/contracts/sides";
import type { LandingSpot } from "@cs-grenade/sync";
import type { GrenadeLineupFilter } from "./grenade-lineup-filter";

import { Array, Option, pipe } from "effect";

import { LandingSpotChoice } from "@cs-grenade/contracts/grenade-lineups";

import { matchesFilter } from "./grenade-lineup-filter";

export interface SavedGrenadeLineupView {
  readonly radar: Option.Option<string>;
  readonly grenade: Grenade;
  readonly side: Side;
  readonly landingSpot: string;
  readonly grenadeLineup: string;
}

export const savedGrenadeLineupViewOf = (
  draft: GrenadeLineupDraft,
  {
    grenadeLineupId,
    landingSpots,
    filter,
  }: {
    readonly grenadeLineupId: string;
    readonly landingSpots: ReadonlyArray<LandingSpot>;
    readonly filter: GrenadeLineupFilter;
  },
): SavedGrenadeLineupView => ({
  radar: LandingSpotChoice.match(draft.landingSpot, {
    New: ({ radarId }) => Option.some<string>(radarId),
    Existing: ({ id }) =>
      pipe(
        landingSpots,
        Array.findFirst((landingSpot) => landingSpot.id === id),
        Option.map((landingSpot) => landingSpot.radarId),
      ),
  }),
  grenade: draft.grenade,
  side: matchesFilter(draft, { ...filter, grenade: draft.grenade }) ? filter.side : "any",
  landingSpot: draft.landingSpot.id,
  grenadeLineup: grenadeLineupId,
});

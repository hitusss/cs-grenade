import type { GrenadeLineup, LandingSpot } from "@cs-grenade/sync";

import { Array, pipe } from "effect";

import { grenades, type Grenade } from "@cs-grenade/contracts/grenades";
import { sides, type Side } from "@cs-grenade/contracts/sides";

import { matchesSide } from "@/features/sides/side-filter";

export interface GrenadeLineupFilter {
  readonly grenade: Grenade;
  readonly side: Side;
}

export const defaultFilter: GrenadeLineupFilter = { grenade: grenades[0], side: sides[0] };

export const matchesFilter = (
  grenadeLineup: { readonly grenade: Grenade; readonly side: Side },
  filter: GrenadeLineupFilter,
): boolean =>
  grenadeLineup.grenade === filter.grenade &&
  matchesSide({ filter: filter.side, side: grenadeLineup.side });

export const filterLandingSpots = <
  T extends LandingSpot & { readonly grenadeLineups: ReadonlyArray<GrenadeLineup> },
>(
  landingSpots: ReadonlyArray<T>,
  filter: GrenadeLineupFilter,
): ReadonlyArray<T> =>
  pipe(
    landingSpots,
    Array.map((landingSpot) => {
      const grenadeLineups = Array.filter(landingSpot.grenadeLineups, (grenadeLineup) =>
        matchesFilter(grenadeLineup, filter),
      );

      return { ...landingSpot, grenadeLineups };
    }),
    Array.filter((spot) => Array.isReadonlyArrayNonEmpty(spot.grenadeLineups)),
  );

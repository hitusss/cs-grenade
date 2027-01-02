import type { Grenade } from "@cs-grenade/contracts/grenades";
import type { Side } from "@cs-grenade/contracts/sides";
import type { GrenadeLineup } from "@cs-grenade/sync";
import type { LandingSpotWithGrenadeLineups } from "./landing-spot-with-grenade-lineups";

import { Array, pipe } from "effect";

import { grenades } from "@cs-grenade/contracts/grenades";
import { sides } from "@cs-grenade/contracts/sides";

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

export const keepGrenadeLineups = <T extends LandingSpotWithGrenadeLineups>(
  landingSpots: ReadonlyArray<T>,
  keeps: (grenadeLineup: GrenadeLineup) => boolean,
): ReadonlyArray<T> =>
  pipe(
    landingSpots,
    Array.map((landingSpot) => ({
      ...landingSpot,
      grenadeLineups: Array.filter(landingSpot.grenadeLineups, keeps),
    })),
    Array.filter(({ grenadeLineups }) => Array.isReadonlyArrayNonEmpty(grenadeLineups)),
  );

export const filterLandingSpots = <T extends LandingSpotWithGrenadeLineups>(
  landingSpots: ReadonlyArray<T>,
  filter: GrenadeLineupFilter,
): ReadonlyArray<T> =>
  keepGrenadeLineups(landingSpots, (grenadeLineup) => matchesFilter(grenadeLineup, filter));

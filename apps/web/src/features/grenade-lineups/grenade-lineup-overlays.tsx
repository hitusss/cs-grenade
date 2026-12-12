import type { GrenadeLineup, LandingSpot } from "@cs-grenade/sync";
import type { GrenadeLineupFilter } from "./grenade-lineup-filter";

import { MapLine } from "@/features/maps/map-marker";
import { matchesFilter } from "./grenade-lineup-filter";
import { LandingSpotMarker, ThrowPositionMarker } from "./markers";
import { throwPositionOf } from "./throw-position";

export type LandingSpotWithGrenadeLineups = LandingSpot & {
  readonly grenadeLineups: ReadonlyArray<GrenadeLineup>;
};

/** The Landing Spots with Grenade Lineups the filter shows, each with only those. */
export const filterLandingSpots = (
  landingSpots: ReadonlyArray<LandingSpotWithGrenadeLineups>,
  filter: GrenadeLineupFilter,
): ReadonlyArray<LandingSpotWithGrenadeLineups> =>
  landingSpots.flatMap((landingSpot) => {
    const grenadeLineups = landingSpot.grenadeLineups.filter((grenadeLineup) =>
      matchesFilter(grenadeLineup, filter),
    );
    return grenadeLineups.length === 0 ? [] : [{ ...landingSpot, grenadeLineups }];
  });

/** How close, as a fraction of the Radar, Throw Positions are to share a marker. */
const samePlace = 0.008;

/**
 * Grenade Lineups thrown from the same place, in groups. Their markers would stack, at
 * any zoom, so only the top one could be clicked.
 */
export const groupByThrowPosition = <
  T extends { readonly throwX: number; readonly throwY: number },
>(
  grenadeLineups: ReadonlyArray<T>,
): ReadonlyArray<readonly [T, ...Array<T>]> => {
  const groups: Array<[T, ...Array<T>]> = [];
  for (const grenadeLineup of grenadeLineups) {
    const group = groups.find(
      ([first]) =>
        Math.hypot(first.throwX - grenadeLineup.throwX, first.throwY - grenadeLineup.throwY) <=
        samePlace,
    );
    if (group === undefined) groups.push([grenadeLineup]);
    else group.push(grenadeLineup);
  }
  return groups;
};

const countOf = (count: number) => (count === 1 ? "1 Grenade Lineup" : `${count} Grenade Lineups`);

/**
 * A Radar's Landing Spots. Once one is selected, only it shows, with the Throw Positions
 * of its Grenade Lineups on the Radar shown, each joined to it by a line. On a Radar
 * other than its own, such as a floor above, the Landing Spot shows faded where it is
 * below, and selecting it shows its own Radar.
 */
export function GrenadeLineupOverlays({
  radarId,
  radars,
  landingSpots,
  filter,
  selectedLandingSpotId,
  onSelectLandingSpot,
  onShowRadar,
  onOpenGrenadeLineup,
}: {
  radarId: string;
  /** The Map's Radars, to name the one a Landing Spot is on. */
  radars: ReadonlyArray<{ readonly id: string; readonly name: string }>;
  /** Already filtered, with `filterLandingSpots`. */
  landingSpots: ReadonlyArray<LandingSpotWithGrenadeLineups>;
  filter: GrenadeLineupFilter;
  selectedLandingSpotId: string | undefined;
  onSelectLandingSpot: (landingSpotId: string | undefined) => void;
  onShowRadar: (radarId: string) => void;
  onOpenGrenadeLineup: (grenadeLineupId: string) => void;
}) {
  const selected = landingSpots.find((landingSpot) => landingSpot.id === selectedLandingSpotId);
  if (selected === undefined) {
    return landingSpots
      .filter((landingSpot) => landingSpot.radarId === radarId)
      .map((landingSpot) => (
        <LandingSpotMarker
          key={landingSpot.id}
          point={landingSpot}
          grenade={filter.grenade}
          label={`${landingSpot.name}, ${countOf(landingSpot.grenadeLineups.length)}`}
          onSelect={() => onSelectLandingSpot(landingSpot.id)}
        />
      ));
  }
  const throwsHere = selected.grenadeLineups.filter(
    (grenadeLineup) => grenadeLineup.throwRadarId === radarId,
  );
  const throwGroups = groupByThrowPosition(throwsHere);
  const onThisRadar = selected.radarId === radarId;
  const landingSpotRadar = radars.find((radar) => radar.id === selected.radarId);
  return (
    <>
      {throwGroups.map(([first]) => (
        <MapLine key={`line-${first.id}`} from={throwPositionOf(first)} to={selected} />
      ))}
      <LandingSpotMarker
        point={selected}
        grenade={filter.grenade}
        label={
          onThisRadar
            ? `${selected.name}, ${countOf(selected.grenadeLineups.length)}`
            : `${selected.name}, on ${landingSpotRadar?.name ?? "another Radar"}`
        }
        selected={onThisRadar}
        faded={!onThisRadar}
        onSelect={
          onThisRadar ? () => onSelectLandingSpot(undefined) : () => onShowRadar(selected.radarId)
        }
      />
      {throwGroups.map((group) => {
        const [first] = group;
        return (
          <ThrowPositionMarker
            key={first.id}
            point={throwPositionOf(first)}
            label={group.length > 1 ? `${countOf(group.length)} thrown from here` : first.name}
            grenadeLineups={group}
            onSelect={() => onOpenGrenadeLineup(first.id)}
            onOpenGrenadeLineup={onOpenGrenadeLineup}
          />
        );
      })}
    </>
  );
}

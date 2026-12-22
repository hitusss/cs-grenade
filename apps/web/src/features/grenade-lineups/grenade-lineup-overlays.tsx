import type { GrenadeLineup, LandingSpot } from "@cs-grenade/sync";
import type { GrenadeLineupFilter } from "./grenade-lineup-filter";

import { Array, Option } from "effect";

import { MapLine } from "@/features/maps/map-marker";
import { grenadeLineupCount } from "./labels";
import { LandingSpotMarker, ThrowPositionMarker } from "./markers";
import { groupByThrowPosition, throwPositionOf } from "./throw-position";

export type LandingSpotWithGrenadeLineups = LandingSpot & {
  readonly grenadeLineups: ReadonlyArray<GrenadeLineup>;
};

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
  radars: ReadonlyArray<{ readonly id: string; readonly name: string }>;
  landingSpots: ReadonlyArray<LandingSpotWithGrenadeLineups>;
  filter: GrenadeLineupFilter;
  selectedLandingSpotId: string | undefined;
  onSelectLandingSpot: (landingSpotId: string | undefined) => void;
  onShowRadar: (radarId: string) => void;
  onOpenGrenadeLineup: (grenadeLineupId: string) => void;
}) {
  const selectedSpot = Array.findFirst(
    landingSpots,
    (landingSpot) => landingSpot.id === selectedLandingSpotId,
  );
  if (Option.isNone(selectedSpot)) {
    const spotsHere = Array.filter(landingSpots, (spot) => spot.radarId === radarId);

    return Array.map(spotsHere, (landingSpot) => (
      <LandingSpotMarker
        key={landingSpot.id}
        point={landingSpot}
        grenade={filter.grenade}
        label={`${landingSpot.name}, ${grenadeLineupCount(landingSpot.grenadeLineups.length)}`}
        onSelect={() => onSelectLandingSpot(landingSpot.id)}
      />
    ));
  } else {
    const selected = selectedSpot.value;

    const throwsHere = Array.filter(
      selected.grenadeLineups,
      (grenadeLineup) => grenadeLineup.throwRadarId === radarId,
    );
    const throwGroups = groupByThrowPosition(throwsHere);
    const onThisRadar = selected.radarId === radarId;
    const selectedRadar = Array.findFirst(radars, (radar) => radar.id === selected.radarId);

    return (
      <>
        {Array.map(throwGroups, ([first]) => (
          <MapLine key={`line-${first.id}`} from={throwPositionOf(first)} to={selected} />
        ))}
        <LandingSpotMarker
          point={selected}
          grenade={filter.grenade}
          label={
            onThisRadar
              ? `${selected.name}, ${grenadeLineupCount(selected.grenadeLineups.length)}`
              : `${selected.name}, on ${Option.getOrUndefined(selectedRadar)?.name ?? "another Radar"}`
          }
          selected={onThisRadar}
          faded={!onThisRadar}
          onSelect={
            onThisRadar ? () => onSelectLandingSpot(undefined) : () => onShowRadar(selected.radarId)
          }
        />
        <ThrowPositionMarkers groups={throwGroups} onOpenGrenadeLineup={onOpenGrenadeLineup} />
      </>
    );
  }
}

export function ThrowPositionMarkers({
  groups,
  onOpenGrenadeLineup,
}: {
  groups: ReadonlyArray<readonly [GrenadeLineup, ...GrenadeLineup[]]>;
  onOpenGrenadeLineup: ((id: string) => void) | undefined;
}) {
  return Array.map(groups, (group) => {
    const [first] = group;
    return (
      <ThrowPositionMarker
        key={first.id}
        point={throwPositionOf(first)}
        label={
          group.length > 1 ? `${grenadeLineupCount(group.length)} thrown from here` : first.name
        }
        grenadeLineups={group}
        disabled={!onOpenGrenadeLineup}
        onOpenGrenadeLineup={onOpenGrenadeLineup}
      />
    );
  });
}

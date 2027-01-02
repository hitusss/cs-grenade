import type { GrenadeLineup } from "@cs-grenade/sync";
import type { GrenadeLineupFilter } from "./grenade-lineup-filter";
import type { LandingSpotWithGrenadeLineups } from "./landing-spot-with-grenade-lineups";

import { Array, Option } from "effect";

import { MapLine } from "@/features/maps/map-marker";
import { formatRadarName } from "@/features/maps/viewed-radar";
import { formatGrenadeLineupCount, formatLandingSpot } from "./labels";
import { LandingSpotMarker, ThrowPositionMarker } from "./markers";
import { groupByThrowPosition, throwPositionOf } from "./throw-position";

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
  selectedLandingSpotId: Option.Option<string>;
  onSelectLandingSpot: (landingSpotId: Option.Option<string>) => void;
  onShowRadar: (radarId: string) => void;
  onOpenGrenadeLineup: (grenadeLineupId: string) => void;
}) {
  const selectedLandingSpot = Array.findFirst(landingSpots, ({ id }) =>
    Option.contains(selectedLandingSpotId, id),
  );
  if (Option.isNone(selectedLandingSpot)) {
    const landingSpotsHere = Array.filter(
      landingSpots,
      (landingSpot) => landingSpot.radarId === radarId,
    );

    return Array.map(landingSpotsHere, (landingSpot) => (
      <LandingSpotMarker
        key={landingSpot.id}
        point={landingSpot}
        grenade={filter.grenade}
        label={formatLandingSpot(landingSpot)}
        onSelect={() => onSelectLandingSpot(Option.some(landingSpot.id))}
      />
    ));
  } else {
    const selected = selectedLandingSpot.value;

    const throwsHere = Array.filter(
      selected.grenadeLineups,
      (grenadeLineup) => grenadeLineup.throwRadarId === radarId,
    );
    const throwGroups = groupByThrowPosition(throwsHere);
    const onThisRadar = selected.radarId === radarId;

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
              ? formatLandingSpot(selected)
              : `${selected.name}, on ${formatRadarName(radars, selected.radarId)}`
          }
          selected={onThisRadar}
          faded={!onThisRadar}
          onSelect={
            onThisRadar
              ? () => onSelectLandingSpot(Option.none())
              : () => onShowRadar(selected.radarId)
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
          group.length > 1
            ? `${formatGrenadeLineupCount(group.length)} thrown from here`
            : first.name
        }
        grenadeLineups={group}
        disabled={!onOpenGrenadeLineup}
        onOpenGrenadeLineup={onOpenGrenadeLineup}
      />
    );
  });
}

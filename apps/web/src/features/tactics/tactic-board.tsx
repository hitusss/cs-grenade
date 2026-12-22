import type { Drawings } from "@cs-grenade/contracts/drawing";
import type { LandingSpotWithGrenadeLineups } from "@/features/grenade-lineups/grenade-lineup-overlays";
import type { ViewedRadar } from "@/features/maps/viewed-radar";

import { lazyRouteComponent } from "@tanstack/react-router";
import { Array, Option, pipe } from "effect";

import { DrawingToolbar } from "@/features/drawing/drawing-toolbar";
import { useDrawing } from "@/features/drawing/use-drawing";
import { ThrowPositionMarkers } from "@/features/grenade-lineups/grenade-lineup-overlays";
import { grenadeLineupCount } from "@/features/grenade-lineups/labels";
import { LandingSpotMarker } from "@/features/grenade-lineups/markers";
import { groupByThrowPosition, throwPositionOf } from "@/features/grenade-lineups/throw-position";
import { MapLine } from "@/features/maps/map-marker";
import { MapView } from "@/features/maps/map-view";

const DrawingOverlay = lazyRouteComponent(
  () => import("@/features/drawing/drawing-overlay"),
  "DrawingOverlay",
);

function sharedGrenade(landingSpot: LandingSpotWithGrenadeLineups) {
  return pipe(
    Array.head(landingSpot.grenadeLineups),
    Option.map((first) => first.grenade),
    Option.filter((grenade) =>
      Array.every(landingSpot.grenadeLineups, (item) => item.grenade === grenade),
    ),
  );
}

export function TacticBoard({
  radars,
  landingSpots,
  drawings,
  onChange,
  onOpen,
}: {
  radars: readonly ViewedRadar[];
  landingSpots: readonly LandingSpotWithGrenadeLineups[];
  drawings: Drawings;
  onChange?: ((drawings: Drawings) => void) | undefined;
  onOpen: (id: string) => void;
}) {
  const drawing = useDrawing(drawings, onChange);
  return (
    <section className="@container relative isolate mx-auto w-full max-w-[75dvh] min-w-0 self-start lg:mr-0">
      {drawing.toolbar && (
        <DrawingToolbar {...drawing.toolbar} multipleRadars={radars.length > 1} />
      )}
      <MapView
        className="w-full"
        radars={radars}
        overlays={(radarId) => {
          const spotsHere = Array.filter(
            landingSpots,
            (spot) =>
              spot.radarId === radarId && Array.isReadonlyArrayNonEmpty(spot.grenadeLineups),
          );

          return (
            <>
              <DrawingOverlay
                key={`${radarId}:${drawing.overlay.tool}`}
                radarId={radarId}
                {...drawing.overlay}
              />
              {Array.map(spotsHere, (spot) => (
                <LandingSpotMarker
                  key={spot.id}
                  point={spot}
                  label={`${spot.name}, ${grenadeLineupCount(spot.grenadeLineups.length)}`}
                  grenade={Option.getOrUndefined(sharedGrenade(spot))}
                  grenadeLineups={spot.grenadeLineups}
                  disabled={!drawing.panning}
                  onOpenGrenadeLineup={onOpen}
                />
              ))}
              {Array.flatMap(spotsHere, (spot) =>
                pipe(
                  spot.grenadeLineups,
                  Array.filter((item) => item.throwRadarId === radarId),
                  Array.map((item) => (
                    <MapLine key={item.id} from={throwPositionOf(item)} to={spot} />
                  )),
                ),
              )}
              <ThrowPositionMarkers
                groups={groupByThrowPosition(
                  Array.flatMap(landingSpots, (spot) =>
                    Array.filter(spot.grenadeLineups, (item) => item.throwRadarId === radarId),
                  ),
                )}
                onOpenGrenadeLineup={drawing.panning ? onOpen : undefined}
              />
            </>
          );
        }}
      />
    </section>
  );
}

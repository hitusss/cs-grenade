import type { Drawings } from "@cs-grenade/contracts/drawing";
import type { LandingSpotWithGrenadeLineups } from "@/features/grenade-lineups/landing-spot-with-grenade-lineups";
import type { ViewedRadar } from "@/features/maps/viewed-radar";

import { Array, Option, pipe } from "effect";

import { DrawingOverlay } from "@/features/drawing/drawing-overlay";
import { DrawingToolbar } from "@/features/drawing/drawing-toolbar";
import { useDrawing } from "@/features/drawing/use-drawing";
import { ThrowPositionMarkers } from "@/features/grenade-lineups/grenade-lineup-overlays";
import { formatLandingSpot } from "@/features/grenade-lineups/labels";
import { LandingSpotMarker } from "@/features/grenade-lineups/markers";
import { groupByThrowPosition, throwPositionOf } from "@/features/grenade-lineups/throw-position";
import { MapLine } from "@/features/maps/map-marker";
import { MapView } from "@/features/maps/map-view";

const sharedGrenadeOf = (landingSpot: LandingSpotWithGrenadeLineups) => {
  return pipe(
    Array.head(landingSpot.grenadeLineups),
    Option.map((first) => first.grenade),
    Option.filter((grenade) =>
      Array.every(landingSpot.grenadeLineups, (item) => item.grenade === grenade),
    ),
  );
};

export function TacticBoard({
  radars,
  landingSpots,
  drawings,
  onChange,
  onOpen,
}: {
  radars: ReadonlyArray<ViewedRadar>;
  landingSpots: ReadonlyArray<LandingSpotWithGrenadeLineups>;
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
          const landingSpotsHere = Array.filter(
            landingSpots,
            (landingSpot) =>
              landingSpot.radarId === radarId &&
              Array.isReadonlyArrayNonEmpty(landingSpot.grenadeLineups),
          );

          return (
            <>
              <DrawingOverlay
                key={`${radarId}:${drawing.overlay.tool}`}
                radarId={radarId}
                {...drawing.overlay}
              />
              {Array.map(landingSpotsHere, (landingSpot) => (
                <LandingSpotMarker
                  key={landingSpot.id}
                  point={landingSpot}
                  label={formatLandingSpot(landingSpot)}
                  grenade={Option.getOrUndefined(sharedGrenadeOf(landingSpot))}
                  grenadeLineups={landingSpot.grenadeLineups}
                  disabled={!drawing.panning}
                  onOpenGrenadeLineup={onOpen}
                />
              ))}
              {Array.flatMap(landingSpotsHere, (landingSpot) =>
                pipe(
                  landingSpot.grenadeLineups,
                  Array.filter((item) => item.throwRadarId === radarId),
                  Array.map((item) => (
                    <MapLine key={item.id} from={throwPositionOf(item)} to={landingSpot} />
                  )),
                ),
              )}
              <ThrowPositionMarkers
                groups={groupByThrowPosition(
                  Array.flatMap(landingSpots, (landingSpot) =>
                    Array.filter(
                      landingSpot.grenadeLineups,
                      (item) => item.throwRadarId === radarId,
                    ),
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

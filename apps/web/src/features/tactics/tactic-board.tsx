import type { Drawings } from "@cs-grenade/contracts/drawing";
import type { LandingSpotWithGrenadeLineups } from "@/features/grenade-lineups/grenade-lineup-overlays";
import type { ViewedRadar } from "@/features/maps/map-view";

import { lazyRouteComponent } from "@tanstack/react-router";

import { DrawingToolbar } from "@/features/drawing/drawing-toolbar";
import { useDrawing } from "@/features/drawing/use-drawing";
import {
  countOf,
  groupByThrowPosition,
  ThrowPositionMarkers,
} from "@/features/grenade-lineups/grenade-lineup-overlays";
import { LandingSpotMarker } from "@/features/grenade-lineups/markers";
import { throwPositionOf } from "@/features/grenade-lineups/throw-position";
import { MapLine } from "@/features/maps/map-marker";
import { MapView } from "@/features/maps/map-view";

const DrawingOverlay = lazyRouteComponent(
  () => import("@/features/drawing/drawing-overlay"),
  "DrawingOverlay",
);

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
        overlays={(radarId) => (
          <>
            <DrawingOverlay
              key={`${radarId}:${drawing.overlay.tool}`}
              radarId={radarId}
              {...drawing.overlay}
            />
            {landingSpots.map((spot) => {
              const first = spot.grenadeLineups[0];
              if (!first || spot.radarId !== radarId) return null;
              return (
                <LandingSpotMarker
                  key={spot.id}
                  point={spot}
                  label={`${spot.name}, ${countOf(spot.grenadeLineups.length)}`}
                  grenade={
                    spot.grenadeLineups.every((item) => item.grenade === first.grenade)
                      ? first.grenade
                      : undefined
                  }
                  grenadeLineups={spot.grenadeLineups}
                  disabled={!drawing.panning}
                  onOpenGrenadeLineup={onOpen}
                />
              );
            })}
            {landingSpots.flatMap((spot) =>
              spot.radarId === radarId
                ? spot.grenadeLineups
                    .filter((item) => item.throwRadarId === radarId)
                    .map((item) => <MapLine key={item.id} from={throwPositionOf(item)} to={spot} />)
                : [],
            )}
            <ThrowPositionMarkers
              groups={groupByThrowPosition(
                landingSpots.flatMap((spot) =>
                  spot.grenadeLineups.filter((item) => item.throwRadarId === radarId),
                ),
              )}
              onOpenGrenadeLineup={drawing.panning ? onOpen : undefined}
            />
          </>
        )}
      />
    </section>
  );
}

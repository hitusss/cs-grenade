import type { RadarPoint } from "@cs-grenade/contracts/maps";
import type { ReactNode } from "react";

import { ClientOnly } from "@tanstack/react-router";
import { lazy, Suspense } from "react";

import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export interface ViewedRadar {
  readonly id: string;
  readonly name: string;
  readonly imageUrl: string;
}

export interface MapViewProps {
  /** Upper floors first. */
  readonly radars: ReadonlyArray<ViewedRadar>;
  /** The Radar shown. Without it, the viewer starts on the first and keeps its own choice. */
  readonly radarId?: string | undefined;
  readonly onRadarChange?: ((radarId: string) => void) | undefined;
  /**
   * What to draw on the Radar shown, such as `MapMarker`s and `MapLine`s. Called with
   * the Radar's id, once its image has loaded.
   */
  readonly overlays?: ((radarId: string) => ReactNode) | undefined;
  /** Called with the point clicked on the Radar shown, outside any marker. */
  readonly onPick?: ((radarId: string, point: RadarPoint) => void) | undefined;
  /** Shows a crosshair over the Radar, for when clicking it places something. */
  readonly picking?: boolean | undefined;
  readonly className?: string | undefined;
}

// Leaflet reads `window` when it loads, so it only loads in the browser.
const MapCanvas = lazy(() => import("./map-canvas"));

/**
 * A zoomable, pannable CS2 Map, one Radar at a time, with `overlays` such as Landing
 * Spots and Throw Positions drawn on top of the Radar shown. It is always square, like a
 * Radar, so give it a width and its height follows.
 */
export function MapView({ className, ...props }: MapViewProps) {
  const fallback = <Skeleton className="absolute inset-0 rounded-none" />;
  return (
    <div
      className={cn(
        "relative isolate aspect-square overflow-hidden rounded-lg bg-neutral-800 dark:bg-neutral-900",
        className,
      )}
    >
      <ClientOnly fallback={fallback}>
        <Suspense fallback={fallback}>
          <MapCanvas {...props} />
        </Suspense>
      </ClientOnly>
    </div>
  );
}

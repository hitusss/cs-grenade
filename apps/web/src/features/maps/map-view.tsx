import type { RadarPoint } from "@cs-grenade/contracts/maps";
import type { ReactNode } from "react";
import type { RadarsUpperFloorFirst } from "./radar-order";

import { ClientOnly, lazyRouteComponent } from "@tanstack/react-router";
import { Suspense } from "react";

import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { MapLine, MapMarker } from "./map-marker";

export interface ViewedRadar {
  readonly id: string;
  readonly name: string;
  readonly imageUrl: string;
}

export interface MapViewProps {
  readonly radars: RadarsUpperFloorFirst;
  readonly radarId?: string | undefined;
  readonly onRadarChange?: ((radarId: string) => void) | undefined;
  readonly overlays?: ((radarId: string) => ReactNode) | undefined;
  readonly onPick?: ((radarId: string, point: RadarPoint) => void) | undefined;
  readonly picking?: boolean | undefined;
  readonly className?: string | undefined;
}

// Leaflet reads `window` when it loads, so it only loads in the browser.
const MapCanvas = lazyRouteComponent(async () => {
  const [canvas] = await Promise.all([
    import("./map-canvas"),
    MapMarker.preload?.(),
    MapLine.preload?.(),
  ]);
  return canvas;
});

export const preloadMapCanvas = () => MapCanvas.preload?.();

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

import type { RadarPoint } from "@cs-grenade/contracts/maps";
import type { ReactNode } from "react";
import type { RadarsUppermostFirst } from "./viewed-radar";

import { ClientOnly, lazyRouteComponent } from "@tanstack/react-router";
import { Suspense } from "react";

import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { preloadMapOverlays } from "./map-marker";

export type PointSelectHandler = (radarId: string, point: RadarPoint) => void;

export interface MapViewProps {
  radars: RadarsUppermostFirst;
  radarId?: string | undefined;
  onRadarChange?: ((radarId: string) => void) | undefined;
  overlays?: ((radarId: string) => ReactNode) | undefined;
  onPointSelect?: PointSelectHandler | undefined;
  placingMarker?: boolean | undefined;
  className?: string | undefined;
}

// Leaflet reads `window` when it loads, so it only loads in the browser.
// https://github.com/Leaflet/Leaflet/blob/v1.9.4/src/core/Browser.js
const MapCanvas = lazyRouteComponent(async () => {
  const [canvas] = await Promise.all([import("./map-canvas"), preloadMapOverlays()]);

  return canvas;
}, "MapCanvas");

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

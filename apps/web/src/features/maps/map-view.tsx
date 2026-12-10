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
  readonly className?: string | undefined;
}

// Leaflet reads `window` when it loads, so it only loads in the browser.
const MapCanvas = lazy(() => import("./map-canvas"));

/**
 * A zoomable, pannable CS2 Map, one Radar at a time. Landing Spots and Throw
 * Positions will be drawn on top of the Radar shown.
 */
export function MapView({ className, ...props }: MapViewProps) {
  const fallback = <Skeleton className="absolute inset-0 rounded-none" />;
  return (
    <div
      className={cn(
        "relative isolate min-h-80 overflow-hidden rounded-lg bg-neutral-800 dark:bg-neutral-900",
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

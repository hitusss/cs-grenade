import type { RadarPoint } from "@cs-grenade/contracts/maps";
import type { ReactNode } from "react";

import { lazy, Suspense } from "react";

export interface MapMarkerProps {
  /** Where on the Radar it sits. Its content is centered on this point. */
  readonly point: RadarPoint;
  /** What it marks, read out by screen readers and shown on hover. */
  readonly label: string;
  /** Makes it a button. Without it, or `popover`, the marker is only shown. */
  readonly onSelect?: (() => void) | undefined;
  /**
   * Makes it a button that opens this next to it, such as a list to choose from. Given
   * a function that closes it, for once something is chosen.
   */
  readonly popover?: ((close: () => void) => ReactNode) | undefined;
  /** For a marker that toggles something, whether it's on. */
  readonly pressed?: boolean | undefined;
  /** Markers with a higher offset are drawn over others. */
  readonly zIndexOffset?: number | undefined;
  /** Classes for the element holding the content. */
  readonly className?: string | undefined;
  /** What the marker looks like. */
  readonly children: ReactNode;
}

export interface MapLineProps {
  readonly from: RadarPoint;
  readonly to: RadarPoint;
  readonly className?: string | undefined;
}

// Leaflet reads `window` when it loads, so the overlays load in the browser, once a
// MapView has loaded Leaflet anyway.
const MarkerOverlay = lazy(() =>
  import("./map-overlays").then((overlays) => ({ default: overlays.MarkerOverlay })),
);
const LineOverlay = lazy(() =>
  import("./map-overlays").then((overlays) => ({ default: overlays.LineOverlay })),
);

/**
 * Something marked on a Radar, drawn in a MapView's `overlays`. What it looks like is
 * up to its `children`; it keeps its size whatever the zoom.
 */
export function MapMarker(props: MapMarkerProps) {
  return (
    <Suspense fallback={null}>
      <MarkerOverlay {...props} />
    </Suspense>
  );
}

/** A line between two points on a Radar, drawn in a MapView's `overlays`. */
export function MapLine(props: MapLineProps) {
  return (
    <Suspense fallback={null}>
      <LineOverlay {...props} />
    </Suspense>
  );
}

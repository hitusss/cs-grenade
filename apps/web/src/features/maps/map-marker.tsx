import type { RadarPoint } from "@cs-grenade/contracts/maps";
import type { ReactNode } from "react";

import { lazy, Suspense } from "react";

export interface MapMarkerProps {
  readonly point: RadarPoint;
  readonly label: string;
  readonly onSelect?: (() => void) | undefined;
  readonly popover?: ((close: () => void) => ReactNode) | undefined;
  readonly pressed?: boolean | undefined;
  readonly zIndexOffset?: number | undefined;
  readonly className?: string | undefined;
  readonly children: ReactNode;
}

export interface MapLineProps {
  readonly from: RadarPoint;
  readonly to: RadarPoint;
  readonly className?: string | undefined;
}

// Leaflet reads `window` when it loads, so the overlays load in the browser.
const MarkerOverlay = lazy(() =>
  import("./map-overlays").then((overlays) => ({ default: overlays.MarkerOverlay })),
);
const LineOverlay = lazy(() =>
  import("./map-overlays").then((overlays) => ({ default: overlays.LineOverlay })),
);

export function MapMarker(props: MapMarkerProps) {
  return (
    <Suspense fallback={null}>
      <MarkerOverlay {...props} />
    </Suspense>
  );
}

export function MapLine(props: MapLineProps) {
  return (
    <Suspense fallback={null}>
      <LineOverlay {...props} />
    </Suspense>
  );
}

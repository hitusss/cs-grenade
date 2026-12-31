import type { RadarPoint } from "@cs-grenade/contracts/maps";
import type { ReactNode } from "react";

import { lazyRouteComponent } from "@tanstack/react-router";

export interface MapMarkerProps {
  readonly point: RadarPoint;
  readonly label: string;
  readonly onSelect?: (() => void) | undefined;
  readonly renderChoices?: ((close: () => void) => ReactNode) | undefined;
  readonly selected?: boolean | undefined;
  readonly stackingPriority?: number | undefined;
  readonly className?: string | undefined;
  readonly children: ReactNode;
}

export interface MapLineProps {
  readonly from: RadarPoint;
  readonly to: RadarPoint;
  readonly className?: string | undefined;
}

const loadOverlays = () => import("./map-overlays");

export const MapMarker = lazyRouteComponent(loadOverlays, "MarkerOverlay");
export const MapLine = lazyRouteComponent(loadOverlays, "LineOverlay");

export const preloadMapOverlays = () => Promise.all([MapMarker.preload?.(), MapLine.preload?.()]);

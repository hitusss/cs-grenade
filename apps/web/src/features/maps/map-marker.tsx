import type { RadarPoint } from "@cs-grenade/contracts/maps";
import type { ReactNode } from "react";
import type { MarkerAction } from "./marker-action";

import { lazyRouteComponent } from "@tanstack/react-router";

export interface MapMarkerProps {
  point: RadarPoint;
  label: string;
  action: MarkerAction;
  selected?: boolean | undefined;
  stackingPriority?: number | undefined;
  className?: string | undefined;
  children: ReactNode;
}

export interface MapLineProps {
  from: RadarPoint;
  to: RadarPoint;
  className?: string | undefined;
}

const loadOverlays = () => import("./map-overlays");

export const MapMarker = lazyRouteComponent(loadOverlays, "MarkerOverlay");
export const MapLine = lazyRouteComponent(loadOverlays, "LineOverlay");

export const preloadMapOverlays = () => Promise.all([MapMarker.preload?.(), MapLine.preload?.()]);

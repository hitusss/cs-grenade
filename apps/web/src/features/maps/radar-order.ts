import type { ViewedRadar } from "./map-view";

export type RadarsUpperFloorFirst = ReadonlyArray<ViewedRadar>;

export const uppermostRadarOf = (radars: RadarsUpperFloorFirst): ViewedRadar | undefined =>
  radars[0];

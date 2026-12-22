import type { RadarSpace } from "./radar-space";

import { createContext, useContext } from "react";

export const RadarSpaceContext = createContext<RadarSpace | undefined>(undefined);

export const useRadarSpaceContext = (): RadarSpace => {
  const space = useContext(RadarSpaceContext);
  if (space === undefined) {
    throw new Error(
      "Map overlays must be drawn inside a MapView's overlays. Render the overlay inside MapView.",
    );
  }

  return space;
};

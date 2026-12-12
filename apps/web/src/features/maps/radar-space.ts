import type { RadarPoint } from "@cs-grenade/contracts/maps";

import { createContext, useContext } from "react";

/** Every Radar is laid out this many units wide, so switching Radars keeps the view. */
export const radarWidth = 1024;

export interface RadarSpace {
  readonly width: number;
  readonly height: number;
}

export const radarSpaceOf = (image: { readonly width: number; readonly height: number }) => ({
  width: radarWidth,
  height: (radarWidth * image.height) / image.width,
});

/** Leaflet's simple CRS grows `lat` upwards, so the image's top edge is at `lat = height`. */
export const boundsOf = (space: RadarSpace): [[number, number], [number, number]] => [
  [0, 0],
  [space.height, space.width],
];

export const latLngOf = (space: RadarSpace, point: RadarPoint): [number, number] => [
  space.height * (1 - point.y),
  space.width * point.x,
];

/** The point at `lat`/`lng`, or `undefined` when it's off the Radar. */
export const radarPointOf = (
  space: RadarSpace,
  latLng: { readonly lat: number; readonly lng: number },
): RadarPoint | undefined => {
  const x = latLng.lng / space.width;
  const y = 1 - latLng.lat / space.height;
  return x < 0 || x > 1 || y < 0 || y > 1 ? undefined : { x, y };
};

/** The Radar shown, for the overlays drawn on it. */
export const RadarSpaceContext = createContext<RadarSpace | undefined>(undefined);

export const useRadarSpaceContext = (): RadarSpace => {
  const space = useContext(RadarSpaceContext);
  if (space === undefined)
    throw new Error("Map overlays must be drawn inside a MapView's overlays");
  return space;
};

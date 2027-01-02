import type { RadarPoint } from "@cs-grenade/contracts/maps";

import { Option, Schema } from "effect";

const sharedRadarWidth = 1024;

export const RadarSpace = Schema.Struct({ width: Schema.Finite, height: Schema.Finite });
export type RadarSpace = typeof RadarSpace.Type;

export const radarSpaceOf = (image: { readonly width: number; readonly height: number }) => ({
  width: sharedRadarWidth,
  height: (sharedRadarWidth * image.height) / image.width,
});

// Leaflet's simple CRS grows `lat` upwards, so the image's top edge is at `lat = height`.
// https://github.com/Leaflet/Leaflet/blob/v1.9.4/src/geo/crs/CRS.Simple.js
export const boundsOf = (space: RadarSpace): [[number, number], [number, number]] => [
  [0, 0],
  [space.height, space.width],
];

export const latLngOf = (space: RadarSpace, point: RadarPoint): [number, number] => [
  space.height * (1 - point.y),
  space.width * point.x,
];

export const radarPointOf = (
  space: RadarSpace,
  latLng: { readonly lat: number; readonly lng: number },
): Option.Option<RadarPoint> => {
  const x = latLng.lng / space.width;
  const y = 1 - latLng.lat / space.height;

  return x < 0 || x > 1 || y < 0 || y > 1 ? Option.none() : Option.some({ x, y });
};

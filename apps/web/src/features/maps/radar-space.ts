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

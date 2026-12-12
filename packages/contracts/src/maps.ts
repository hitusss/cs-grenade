import * as Schema from "effect/Schema";

import { MediaId } from "./media.ts";

export const maxMapNameLength = 50;
export const maxRadarNameLength = 50;
export const maxRadarsPerMap = 4;

export const MapName = Schema.String.check(
  Schema.isTrimmed(),
  Schema.isBetweenLength(1, maxMapNameLength),
);

export const RadarName = Schema.String.check(
  Schema.isTrimmed(),
  Schema.isBetweenLength(1, maxRadarNameLength),
);

/** A fraction of a Radar's width or height. */
export const RadarFraction = Schema.Finite.check(Schema.isBetween({ minimum: 0, maximum: 1 }));

/**
 * A point on a Radar, as fractions of its width (from the left) and height (from the
 * top), so it stays put whatever size the Radar's image is.
 */
export const RadarPoint = Schema.Struct({ x: RadarFraction, y: RadarFraction });
export type RadarPoint = typeof RadarPoint.Type;

export const RadarDraft = Schema.Struct({
  id: Schema.String.check(Schema.isNonEmpty()),
  name: RadarName,
  imageMediaId: MediaId,
});
export type RadarDraft = typeof RadarDraft.Type;

/** A Map's Radars, upper floors first. Each Map has at least one. */
export const Radars = Schema.Array(RadarDraft).check(
  Schema.isMinLength(1),
  Schema.isMaxLength(maxRadarsPerMap),
);

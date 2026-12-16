import { Schema } from "effect";

import { MediaId } from "./media.ts";

export const maxMapNameLength = 50;
export const maxRadarNameLength = 50;
export const maxRadarsPerMap = 4;

export const MapId = Schema.NonEmptyString.pipe(Schema.brand("MapId"));
export type MapId = typeof MapId.Type;

export const MapName = Schema.String.check(
  Schema.isTrimmed(),
  Schema.isBetweenLength(1, maxMapNameLength),
);

export const RadarName = Schema.String.check(
  Schema.isTrimmed(),
  Schema.isBetweenLength(1, maxRadarNameLength),
);

export const RadarFraction = Schema.Finite.check(Schema.isBetween({ minimum: 0, maximum: 1 }));

export const RadarPoint = Schema.Struct({ x: RadarFraction, y: RadarFraction });
export interface RadarPoint extends Schema.Schema.Type<typeof RadarPoint> {}

export const RadarId = Schema.String.check(Schema.isNonEmpty()).pipe(Schema.brand("RadarId"));
export type RadarId = typeof RadarId.Type;

export const RadarDraft = Schema.Struct({
  id: RadarId,
  name: RadarName,
  imageMediaId: MediaId,
});
export interface RadarDraft extends Schema.Schema.Type<typeof RadarDraft> {}

export const Radars = Schema.Array(RadarDraft).check(
  Schema.isMinLength(1),
  Schema.isMaxLength(maxRadarsPerMap),
);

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

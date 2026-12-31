import { Array, Schema } from "effect";

import { ClientChosenId } from "./client-chosen-id.ts";
import { MediaId } from "./media.ts";
import { trimmedText } from "./trimmed-text.ts";

export const maxMapNameLength = 50;
export const maxRadarNameLength = 50;
export const maxRadarsPerMap = 4;

export const MapId = ClientChosenId.pipe(Schema.brand("MapId"));
export type MapId = typeof MapId.Type;

export const MapName = trimmedText(maxMapNameLength);

export const RadarName = trimmedText(maxRadarNameLength);

export const RadarFraction = Schema.Finite.check(Schema.isBetween({ minimum: 0, maximum: 1 }));

export const RadarPoint = Schema.Struct({ x: RadarFraction, y: RadarFraction });
export type RadarPoint = typeof RadarPoint.Type;

export const RadarId = ClientChosenId.pipe(Schema.brand("RadarId"));
export type RadarId = typeof RadarId.Type;

export const RadarDraft = Schema.Struct({
  id: RadarId,
  name: RadarName,
  imageMediaId: MediaId,
});
export type RadarDraft = typeof RadarDraft.Type;

export const hasDistinctRadarNames = (radars: ReadonlyArray<{ readonly name: string }>) =>
  new globalThis.Set(Array.map(radars, (radar) => radar.name.toLowerCase())).size === radars.length;

export const Radars = Schema.Array(RadarDraft).check(
  Schema.isMinLength(1),
  Schema.isMaxLength(maxRadarsPerMap),
);

export const MapDraft = Schema.Struct({ name: MapName, logoMediaId: MediaId, radars: Radars });
export type MapDraft = typeof MapDraft.Type;

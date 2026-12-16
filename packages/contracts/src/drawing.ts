import { Schema } from "effect";

import { RadarId, RadarPoint } from "./maps.ts";

export const drawingLimits = { drawings: 256, points: 2048, characters: 100 } as const;
export const textSize = { minimum: 12, maximum: 160, initial: 30 };

const style = {
  radarId: RadarId,
  color: Schema.String.check(Schema.isPattern(/^#[a-fA-F0-9]{6}$/)),
};

export const Drawing = Schema.TaggedUnion({
  Pen: {
    ...style,
    points: Schema.NonEmptyArray(RadarPoint).check(Schema.isMaxLength(drawingLimits.points)),
  },
  Arrow: { ...style, from: RadarPoint, to: RadarPoint },
  Text: {
    ...style,
    at: RadarPoint,
    text: Schema.NonEmptyString.check(Schema.isMaxLength(drawingLimits.characters)),
    fontSize: Schema.optionalKey(Schema.Int.check(Schema.isBetween(textSize))),
  },
});
export type Drawing = typeof Drawing.Type;

export const Drawings = Schema.Array(Drawing).check(Schema.isMaxLength(drawingLimits.drawings));
export type Drawings = typeof Drawings.Type;

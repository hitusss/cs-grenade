import { Schema, Struct } from "effect";

import { Drawing } from "@cs-grenade/contracts/drawing";
import { RadarPoint } from "@cs-grenade/contracts/maps";

import { Handle } from "./drawing-geometry";

export const LabelDraft = Schema.Struct({
  ...Struct.omit(Drawing.cases.Text.fields, ["_tag"]),
  text: Schema.String,
});
export type LabelDraft = typeof LabelDraft.Type;

const SameDrawing = Schema.declare(Schema.is(Drawing));
const SameLabelDraft = Schema.declare(Schema.is(LabelDraft));

export const Gesture = Schema.TaggedUnion({
  Idle: {},
  Stroking: {
    pointerId: Schema.Int,
    points: Schema.NonEmptyArray(RadarPoint),
    preview: Schema.optionalKey(Drawing),
  },
  Dragging: {
    pointerId: Schema.Int,
    original: SameDrawing,
    next: SameDrawing,
    handle: Handle,
    x: Schema.Finite,
    y: Schema.Finite,
  },
  EditingLabel: { label: SameLabelDraft },
});
export type Gesture = typeof Gesture.Type;
export type DraggingGesture = typeof Gesture.cases.Dragging.Type;

export const idle = Gesture.cases.Idle.make({});

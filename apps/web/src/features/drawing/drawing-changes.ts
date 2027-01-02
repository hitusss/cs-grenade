import type { Drawings } from "@cs-grenade/contracts/drawing";
import type { RadarId, RadarPoint } from "@cs-grenade/contracts/maps";
import type { DraggingGesture, LabelDraft } from "./drawing-gesture";
import type { Tool } from "./use-drawing";

import { Array, Option } from "effect";

import { Drawing, drawingLimits } from "@cs-grenade/contracts/drawing";

import { Handle, translated } from "./drawing-geometry";

export const replaceDrawing = (
  drawings: Drawings,
  { previous, next }: { readonly previous: Drawing; readonly next: Drawing },
): Drawings => Array.map(drawings, (drawing) => (drawing === previous ? next : drawing));

export const draggedDrawingOf = (
  { original, handle, x, y }: DraggingGesture,
  {
    pointer,
    canvas,
  }: {
    readonly pointer: { readonly clientX: number; readonly clientY: number };
    readonly canvas: { readonly width: number; readonly height: number };
  },
): Drawing => {
  const unit = Handle.guards.Resize(handle) ? { width: 1, height: 1 } : canvas;

  return translated(original, {
    handle,
    offsetX: (pointer.clientX - x) / unit.width,
    offsetY: (pointer.clientY - y) / unit.height,
  });
};

export const editedLabelOf = (label: LabelDraft, text: string): Option.Option<Drawing> =>
  text === "" || text === label.text
    ? Option.none()
    : Option.some(Drawing.cases.Text.make({ ...label, text }));

export const saveLabel = (
  drawings: Drawings,
  { label, next }: { readonly label: LabelDraft; readonly next: Drawing },
): Drawings => {
  const previous = Array.findFirst(drawings, (drawing) => drawing === label);

  return Option.match(previous, {
    onNone: () => [...drawings, next],
    onSome: (previous) => replaceDrawing(drawings, { previous, next }),
  });
};

export const extendStroke = (
  points: Array.NonEmptyReadonlyArray<RadarPoint>,
  {
    to,
    tool,
    style,
  }: {
    readonly to: RadarPoint;
    readonly tool: Tool;
    readonly style: { readonly radarId: RadarId; readonly color: string };
  },
) => {
  const nextPoints = points.length < drawingLimits.points ? Array.append(points, to) : points;
  const drawing: Drawing =
    tool === "Arrow"
      ? Drawing.cases.Arrow.make({ ...style, from: nextPoints[0], to })
      : Drawing.cases.Pen.make({ ...style, points: nextPoints });

  return { points: nextPoints, drawing };
};

import { expect, test } from "vite-plus/test";

import { Drawing, textSize } from "@cs-grenade/contracts/drawing";
import { RadarId } from "@cs-grenade/contracts/maps";

import { Handle, translated } from "@/features/drawing/drawing-geometry";

const style = { radarId: RadarId.make("upper"), color: "#ffffff" };
const whole = Handle.cases.Whole.make({});

const pen = Drawing.cases.Pen.make({
  ...style,
  points: [
    { x: 0.25, y: 0.5 },
    { x: 0.75, y: 0.5 },
  ],
});

const arrow = Drawing.cases.Arrow.make({
  ...style,
  from: { x: 0.25, y: 0.25 },
  to: { x: 0.5, y: 0.5 },
});

const label = Drawing.cases.Text.make({ ...style, at: { x: 0.5, y: 0.5 }, text: "Window" });

test("a moved pen drawing keeps its shape and stops at the Radar's edge", () => {
  expect(translated(pen, { handle: whole, offsetX: 0.5, offsetY: -0.25 })).toEqual({
    ...pen,
    points: [
      { x: 0.5, y: 0.25 },
      { x: 1, y: 0.25 },
    ],
  });
});

test("a moved arrow keeps its length and stops at the Radar's edge", () => {
  expect(translated(arrow, { handle: whole, offsetX: -0.5, offsetY: 0.25 })).toEqual({
    ...arrow,
    from: { x: 0, y: 0.5 },
    to: { x: 0.25, y: 0.75 },
  });
});

test("dragging one end of an arrow leaves the other end in place", () => {
  const handle = Handle.cases.ArrowEnd.make({ end: "to" });

  expect(translated(arrow, { handle, offsetX: 0.25, offsetY: 2 })).toEqual({
    ...arrow,
    to: { x: 0.75, y: 1 },
  });
});

test("resizing text stays within the smallest and largest size", () => {
  const handle = Handle.cases.Resize.make({ width: 1, height: 1 });
  const resizedBy = (offsetX: number) => translated(label, { handle, offsetX, offsetY: 0 });

  expect(resizedBy(1)).toEqual({ ...label, fontSize: textSize.initial * 1.5 });
  expect(resizedBy(100)).toEqual({ ...label, fontSize: textSize.maximum });
  expect(resizedBy(-100)).toEqual({ ...label, fontSize: textSize.minimum });
});

test("a drawing that can't move any further stays the same drawing", () => {
  const atEdge = { ...label, at: { x: 1, y: 0 } };

  expect(translated(atEdge, { handle: whole, offsetX: 0.5, offsetY: -0.5 })).toBe(atEdge);
  expect(translated(pen, { handle: whole, offsetX: 0, offsetY: 0 })).toBe(pen);
});

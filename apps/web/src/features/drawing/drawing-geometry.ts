import type { RadarPoint } from "@cs-grenade/contracts/maps";
import type { MouseEvent, PointerEvent } from "react";

import { Array, Schema } from "effect";

import { Drawing, textSize } from "@cs-grenade/contracts/drawing";

export const gripRadius = 22;

export const Handle = Schema.TaggedUnion({
  Whole: {},
  ArrowEnd: { end: Schema.Literals(["from", "to"]) },
  Resize: { width: Schema.Finite, height: Schema.Finite },
});
export type Handle = typeof Handle.Type;

const fraction = (n: number) => Math.min(1, Math.max(0, n));

export const pointOf = (event: MouseEvent<SVGRectElement>): RadarPoint => {
  const rect = event.currentTarget.getBoundingClientRect();

  return {
    x: fraction((event.clientX - rect.left) / rect.width),
    y: fraction((event.clientY - rect.top) / rect.height),
  };
};

export const fontSizeOf = ({ fontSize }: { readonly fontSize?: number }) =>
  fontSize ?? textSize.initial;

export const translated = (
  drawing: Drawing,
  {
    handle,
    offsetX,
    offsetY,
  }: { readonly handle: Handle; readonly offsetX: number; readonly offsetY: number },
): Drawing => {
  return Drawing.match(drawing, {
    Text: (label) => {
      if (Handle.guards.Resize(handle)) {
        const { width, height } = handle;
        const factor = 1 + (offsetX * width - offsetY * height) / (width * width + height * height);
        const size = fontSizeOf(label);
        const nextFontSize = Math.max(
          textSize.minimum,
          Math.min(textSize.maximum, Math.round(size * factor)),
        );

        return size === nextFontSize ? label : { ...label, fontSize: nextFontSize };
      } else {
        const x = fraction(label.at.x + offsetX);
        const y = fraction(label.at.y + offsetY);

        return x === label.at.x && y === label.at.y ? label : { ...label, at: { x, y } };
      }
    },
    Pen: (pen) => {
      const { x, y } = Array.reduce(pen.points, { x: offsetX, y: offsetY }, (delta, point) => ({
        x: Math.max(-point.x, Math.min(delta.x, 1 - point.x)),
        y: Math.max(-point.y, Math.min(delta.y, 1 - point.y)),
      }));

      if (!x && !y) {
        return pen;
      }

      return {
        ...pen,
        points: Array.map(pen.points, (point) => ({ x: point.x + x, y: point.y + y })),
      };
    },
    Arrow: (arrow) => {
      if (Handle.guards.ArrowEnd(handle)) {
        const { end } = handle;
        const point = arrow[end];
        const x = fraction(point.x + offsetX);
        const y = fraction(point.y + offsetY);

        return x === point.x && y === point.y ? arrow : { ...arrow, [end]: { x, y } };
      } else {
        const { from, to } = arrow;
        const x = Math.max(-Math.min(from.x, to.x), Math.min(offsetX, 1 - Math.max(from.x, to.x)));
        const y = Math.max(-Math.min(from.y, to.y), Math.min(offsetY, 1 - Math.max(from.y, to.y)));
        const shift = (point: RadarPoint) => ({ x: point.x + x, y: point.y + y });

        if (!x && !y) {
          return arrow;
        }

        return { ...arrow, from: shift(from), to: shift(to) };
      }
    },
  });
};

export const handleAt = (
  event: PointerEvent<SVGGElement>,
  { drawing, selected }: { readonly drawing: Drawing; readonly selected: boolean },
): Handle => {
  let handle: Handle = Handle.cases.Whole.make({});
  const bounds = event.currentTarget.ownerSVGElement?.getBoundingClientRect();
  if (
    Drawing.guards.Text(drawing) &&
    event.target instanceof Element &&
    event.target.matches('[data-handle="resize"]')
  ) {
    const box = event.target.parentElement?.getBoundingClientRect();
    if (box?.width && box.height) {
      handle = Handle.cases.Resize.make({ width: box.width, height: box.height });
    }
  }

  if (selected && Drawing.guards.Arrow(drawing) && bounds) {
    const distance = (point: RadarPoint) =>
      Math.hypot(
        event.clientX - bounds.left - point.x * bounds.width,
        event.clientY - bounds.top - point.y * bounds.height,
      );
    const start = distance(drawing.from);
    const end = distance(drawing.to);
    const middle = distance({
      x: (drawing.from.x + drawing.to.x) / 2,
      y: (drawing.from.y + drawing.to.y) / 2,
    });

    if (Math.min(start, end) <= gripRadius && Math.min(start, end) < middle) {
      handle = Handle.cases.ArrowEnd.make({ end: start < end ? "from" : "to" });
    }
  }

  return handle;
};

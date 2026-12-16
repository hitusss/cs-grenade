import type { Drawing, Drawings } from "@cs-grenade/contracts/drawing";
import type { RadarPoint } from "@cs-grenade/contracts/maps";
import type { MouseEvent, PointerEvent } from "react";
import type { Tool } from "./use-drawing";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { SVGOverlay, useMap, useMapEvent } from "react-leaflet";

import { drawingLimits, textSize } from "@cs-grenade/contracts/drawing";
import { RadarId } from "@cs-grenade/contracts/maps";

import { boundsOf, useRadarSpaceContext } from "@/features/maps/radar-space";

type Handle = "from" | "to" | "whole" | { width: number; height: number };

function translated(drawing: Drawing, handle: Handle, dx: number, dy: number): Drawing {
  if (typeof handle === "object") {
    if (drawing._tag !== "Text") return drawing;
    const { width, height } = handle;
    const factor = 1 + (dx * width - dy * height) / (width * width + height * height);
    const size = drawing.fontSize ?? textSize.initial;
    const fontSize = Math.max(
      textSize.minimum,
      Math.min(textSize.maximum, Math.round(size * factor)),
    );
    return size === fontSize ? drawing : { ...drawing, fontSize };
  }
  if (drawing._tag === "Pen") {
    let x = dx,
      y = dy;
    for (const point of drawing.points) {
      x = Math.max(-point.x, Math.min(x, 1 - point.x));
      y = Math.max(-point.y, Math.min(y, 1 - point.y));
    }
    if (!x && !y) return drawing;
    const shift = (point: RadarPoint) => ({ x: point.x + x, y: point.y + y });
    const [first, ...rest] = drawing.points;
    return { ...drawing, points: [shift(first), ...rest.map(shift)] };
  }
  if (drawing._tag === "Arrow" && handle !== "whole") {
    const point = drawing[handle];
    const x = fraction(point.x + dx);
    const y = fraction(point.y + dy);
    if (x === point.x && y === point.y) return drawing;
    return { ...drawing, [handle]: { x, y } };
  }
  const from = drawing._tag === "Arrow" ? drawing.from : drawing.at;
  const to = drawing._tag === "Arrow" ? drawing.to : drawing.at;
  const x = Math.max(-Math.min(from.x, to.x), Math.min(dx, 1 - Math.max(from.x, to.x)));
  const y = Math.max(-Math.min(from.y, to.y), Math.min(dy, 1 - Math.max(from.y, to.y)));
  const shift = (point: RadarPoint) => ({ x: point.x + x, y: point.y + y });
  if (!x && !y) return drawing;
  return drawing._tag === "Arrow"
    ? { ...drawing, from: shift(from), to: shift(to) }
    : { ...drawing, at: shift(from) };
}

const gripRadius = 22;

function ArrowHandle({
  x,
  y,
  handle,
  scale,
}: {
  x: number;
  y: number;
  handle: "from" | "to";
  scale: number;
}) {
  return (
    <g
      className="group/grip"
      transform={`translate(${x} ${y}) scale(${scale})`}
      style={{ cursor: "grab" }}
    >
      <circle
        r={7}
        stroke="#171717"
        strokeWidth={2}
        fill="#ffffff"
        className="group-hover/grip:stroke-orange-500"
      />
      <circle
        data-handle={handle}
        r={gripRadius}
        fill="transparent"
        className="hover:fill-orange-400/20"
      >
        <title>{handle === "from" ? "Move arrow start" : "Move arrowhead"}</title>
      </circle>
    </g>
  );
}

function Shape({
  drawing,
  handleScale,
  selectable = false,
}: {
  drawing: Drawing;
  handleScale?: number | undefined;
  selectable?: boolean;
}) {
  const { width, height } = useRadarSpaceContext();
  const marker = useId();
  const { color } = drawing;
  switch (drawing._tag) {
    case "Text":
      return <Label drawing={drawing} handleScale={handleScale} />;
    case "Pen":
      return (
        <polyline
          points={drawing.points.map(({ x, y }) => `${x * width},${y * height}`).join(" ")}
          fill="none"
          stroke={color}
          strokeWidth={6}
          style={{ filter: handleScale === undefined ? undefined : "drop-shadow(0 0 4px #ff9800)" }}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      );
    case "Arrow":
      return (
        <>
          <defs>
            <marker id={marker} markerWidth="5" markerHeight="5" refX="4" refY="2.5" orient="auto">
              <path d="M0 0 L5 2.5 L0 5 Z" fill={color} />
            </marker>
          </defs>
          <line
            x1={drawing.from.x * width}
            y1={drawing.from.y * height}
            x2={drawing.to.x * width}
            y2={drawing.to.y * height}
            stroke={color}
            strokeWidth={6}
            markerEnd={`url(#${marker})`}
          />
          {selectable && (
            <line
              x1={drawing.from.x * width}
              y1={drawing.from.y * height}
              x2={drawing.to.x * width}
              y2={drawing.to.y * height}
              stroke="transparent"
              strokeWidth={24}
              vectorEffect="non-scaling-stroke"
            >
              <title>Move whole arrow</title>
            </line>
          )}
          {handleScale !== undefined && (
            <>
              <ArrowHandle
                scale={handleScale}
                handle="from"
                x={drawing.from.x * width}
                y={drawing.from.y * height}
              />
              <ArrowHandle
                scale={handleScale}
                handle="to"
                x={drawing.to.x * width}
                y={drawing.to.y * height}
              />
            </>
          )}
        </>
      );
  }
}

const fraction = (n: number) => Math.min(1, Math.max(0, n));
function pointOf(event: MouseEvent<SVGRectElement>): RadarPoint {
  const rect = event.currentTarget.getBoundingClientRect();
  return {
    x: fraction((event.clientX - rect.left) / rect.width),
    y: fraction((event.clientY - rect.top) / rect.height),
  };
}

type TextDrawing = Extract<Drawing, { _tag: "Text" }>;

function Label({
  drawing,
  onFinish,
  handleScale,
}: {
  drawing: TextDrawing;
  onFinish?: (text: string) => void;
  handleScale?: number | undefined;
}) {
  const size = drawing.fontSize ?? textSize.initial;
  const { width, height } = useRadarSpaceContext();
  const ref = useRef<HTMLDivElement>(null);
  const editing = onFinish !== undefined;
  useLayoutEffect(() => {
    const label = ref.current;
    if (!editing || !label) return;
    label.textContent = drawing.text;
    label.focus({ preventScroll: true });
    window.getSelection()?.selectAllChildren(label);
  }, [drawing, editing]);
  return (
    <foreignObject
      x={width * drawing.at.x}
      y={height * drawing.at.y - (size * 28) / 30}
      width={1}
      height={size * 1.2}
      style={{ overflow: "visible" }}
    >
      <div
        className="relative w-max"
        style={{
          outline: handleScale === undefined ? undefined : `${handleScale * 1.5}px solid #ff9800`,
        }}
      >
        <div
          ref={ref}
          role={editing ? "textbox" : undefined}
          aria-label={editing ? "Radar text" : undefined}
          contentEditable={editing ? "plaintext-only" : undefined}
          spellCheck={false}
          className="w-max min-w-[2px] whitespace-pre font-bold outline-none"
          style={{
            fontSize: size,
            lineHeight: 1.2,
            color: drawing.color,
            caretColor: drawing.color,
            WebkitTextStroke: `${(size * 4) / 30}px black`,
            paintOrder: "stroke",
            pointerEvents: editing ? "auto" : undefined,
            userSelect: editing ? "text" : "none",
          }}
          onInput={(event) => {
            const label = event.currentTarget;
            const text = label.textContent
              .replace(/[\r\n]+/g, " ")
              .slice(0, drawingLimits.characters);
            if (text !== label.textContent) {
              label.textContent = text;
              window.getSelection()?.collapse(label, label.childNodes.length);
            }
          }}
          onBlur={(event) => onFinish?.(event.currentTarget.textContent.trim())}
          onKeyDown={(event) => {
            event.stopPropagation();
            if (event.nativeEvent.isComposing) return;
            if (event.key === "Enter" || event.key === "Escape") {
              event.preventDefault();
              if (event.key === "Escape") event.currentTarget.textContent = drawing.text;
              event.currentTarget.blur();
            }
          }}
        >
          {editing ? undefined : drawing.text}
        </div>
        {handleScale !== undefined && (
          <span
            data-handle="resize"
            title="Resize text"
            className="absolute bottom-full left-full flex size-7 origin-bottom-left cursor-nesw-resize touch-none items-end"
            style={{ transform: `scale(${handleScale}) translate(-3px,3px)` }}
          >
            <span className="pointer-events-none size-3 rounded-sm border-2 border-orange-500 bg-white" />
          </span>
        )}
      </div>
    </foreignObject>
  );
}

export function DrawingOverlay({
  radarId,
  drawings,
  tool,
  color,
  onChange,
}: {
  radarId: string;
  drawings: Drawings;
  tool: Tool;
  color: string;
  onChange: (drawings: Drawings) => void;
}) {
  const map = useMap();
  const [zoom, setZoom] = useState(() => map.getZoom());
  useMapEvent("zoomend", () => setZoom(map.getZoom()));
  const [selected, setSelected] = useState<Drawing>();
  const selectable = tool === "Select";
  const handleScale = map.getZoomScale(0, zoom);
  const space = useRadarSpaceContext();
  const [preview, setPreview] = useState<Drawing>();
  const [editing, setEditing] = useState<TextDrawing>();
  const drag = useRef<{ id: number; drawing: Drawing; handle: Handle; x: number; y: number }>(
    undefined,
  );
  const [moving, setMoving] = useState<{ original: Drawing; next: Drawing }>();
  useEffect(() => {
    if (!selectable || !selected || editing) return;
    const clear = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      drag.current = undefined;
      setMoving(undefined);
      setSelected(undefined);
    };
    document.addEventListener("keydown", clear);
    return () => document.removeEventListener("keydown", clear);
  }, [selectable, selected, editing]);
  function dragDrawing(event: PointerEvent<SVGGElement>, finish: boolean) {
    const current = drag.current;
    const bounds = event.currentTarget.ownerSVGElement?.getBoundingClientRect();
    if (!current || current.id !== event.pointerId || !bounds?.width || !bounds.height) return;
    const next = translated(
      current.drawing,
      current.handle,
      (event.clientX - current.x) / (typeof current.handle === "object" ? 1 : bounds.width),
      (event.clientY - current.y) / (typeof current.handle === "object" ? 1 : bounds.height),
    );
    if (!finish) {
      setMoving({ original: current.drawing, next });
      return;
    }
    drag.current = undefined;
    setMoving(undefined);
    if (next !== current.drawing) {
      setSelected(next);
      onChange(drawings.map((item) => (item === current.drawing ? next : item)));
    }
  }
  function finishLabel(text: string) {
    setEditing(undefined);
    if (!editing || !text || text === editing.text) return;
    const updated = { ...editing, text };
    if (selectable) setSelected(updated);
    onChange(
      drawings.includes(editing)
        ? drawings.map((item) => (item === editing ? updated : item))
        : [...drawings, updated],
    );
  }
  const stroke = useRef<{ id: number; points: [RadarPoint, ...RadarPoint[]] }>(undefined);
  const active = tool !== "Pan";
  useEffect(() => {
    if (!active) return;
    const handlers = [map.dragging, map.touchZoom, map.doubleClickZoom].filter((handler) =>
      handler.enabled(),
    );
    for (const handler of handlers) handler.disable();
    return () => {
      for (const handler of handlers) handler.enable();
    };
  }, [active, map]);
  const style = { radarId: RadarId.make(radarId), color };
  function move(event: PointerEvent<SVGRectElement>, finish: boolean) {
    const current = stroke.current;
    if (!current || current.id !== event.pointerId) return;
    const to = pointOf(event);
    const points = current.points;
    if (points.length < drawingLimits.points) points.push(to);
    const drawing: Drawing =
      tool === "Arrow"
        ? { ...style, _tag: "Arrow", from: points[0], to }
        : { ...style, _tag: "Pen", points: [...points] };
    if (finish) {
      stroke.current = undefined;
      setPreview(undefined);
      onChange([...drawings, drawing]);
    } else setPreview(drawing);
  }
  return (
    <SVGOverlay
      bounds={boundsOf(space)}
      attributes={{ viewBox: `0 0 ${space.width} ${space.height}`, preserveAspectRatio: "none" }}
    >
      {selectable && (
        <rect
          width="100%"
          height="100%"
          fill="transparent"
          style={{ pointerEvents: "all", cursor: "default" }}
          onPointerDown={() => setSelected(undefined)}
        />
      )}
      {tool === "Text" && (
        <rect
          width="100%"
          height="100%"
          fill="transparent"
          style={{ pointerEvents: "all", cursor: "text" }}
          onClick={(event) => {
            if (drawings.length < drawingLimits.drawings)
              setEditing({ ...style, _tag: "Text", at: pointOf(event), text: "" });
          }}
        />
      )}
      {drawings.map(
        (drawing, i) =>
          drawing.radarId === radarId &&
          drawing !== editing && (
            <g
              key={i}
              style={{
                pointerEvents:
                  tool === "Erase"
                    ? "visiblePainted"
                    : (tool === "Text" && drawing._tag === "Text") || selectable
                      ? "all"
                      : "none",
                cursor:
                  selectable && selected === drawing
                    ? "move"
                    : tool === "Text"
                      ? "text"
                      : "pointer",
                touchAction: "none",
              }}
              onClick={() => {
                if (tool === "Text" && drawing._tag === "Text") setEditing(drawing);
              }}
              onDoubleClick={() => {
                if (selectable && drawing._tag === "Text") setEditing(drawing);
              }}
              onPointerDown={(event) => {
                if (event.button !== 0 || !event.isPrimary) return;
                if (tool === "Erase") onChange(drawings.filter((_, index) => index !== i));
                if (!selectable) return;
                setSelected(drawing);
                event.currentTarget.setPointerCapture(event.pointerId);
                let handle: Handle = "whole";
                const bounds = event.currentTarget.ownerSVGElement?.getBoundingClientRect();
                if (
                  drawing._tag === "Text" &&
                  event.target instanceof Element &&
                  event.target.matches('[data-handle="resize"]')
                ) {
                  const box = event.target.parentElement?.getBoundingClientRect();
                  if (box?.width && box.height) handle = { width: box.width, height: box.height };
                }
                if (drawing === selected && drawing._tag === "Arrow" && bounds) {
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
                  if (Math.min(start, end) <= gripRadius && Math.min(start, end) < middle)
                    handle = start < end ? "from" : "to";
                }
                drag.current = {
                  id: event.pointerId,
                  drawing,
                  handle,
                  x: event.clientX,
                  y: event.clientY,
                };
              }}
              onPointerMove={(event) => dragDrawing(event, false)}
              onPointerUp={(event) => dragDrawing(event, true)}
              onLostPointerCapture={() => {
                drag.current = undefined;
                setMoving(undefined);
              }}
            >
              <Shape
                selectable={selectable}
                handleScale={selected === drawing ? handleScale : undefined}
                drawing={moving?.original === drawing ? moving.next : drawing}
              />
            </g>
          ),
      )}
      {preview && <Shape drawing={preview} />}
      {editing && <Label drawing={editing} onFinish={finishLabel} />}
      {(tool === "Arrow" || tool === "Pen") && (
        <rect
          width="100%"
          height="100%"
          fill="transparent"
          style={{ pointerEvents: "all", touchAction: "none", cursor: "crosshair" }}
          onPointerDown={(event) => {
            if (event.button !== 0 || !event.isPrimary || drawings.length >= drawingLimits.drawings)
              return;
            const at = pointOf(event);
            event.currentTarget.setPointerCapture(event.pointerId);
            stroke.current = { id: event.pointerId, points: [at] };
          }}
          onPointerMove={(event) => move(event, false)}
          onPointerUp={(event) => move(event, true)}
          onLostPointerCapture={() => {
            stroke.current = undefined;
            setPreview(undefined);
          }}
        />
      )}
    </SVGOverlay>
  );
}

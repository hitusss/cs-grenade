import type { Drawings } from "@cs-grenade/contracts/drawing";
import type { RadarPoint } from "@cs-grenade/contracts/maps";
import type { MouseEvent, PointerEvent } from "react";
import type { LabelDraft } from "./drawing-gesture";
import type { Tool } from "./use-drawing";

import { Array, Option, pipe } from "effect";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { SVGOverlay, useMap, useMapEvent } from "react-leaflet";

import { Drawing, drawingLimits } from "@cs-grenade/contracts/drawing";
import { RadarId } from "@cs-grenade/contracts/maps";

import { boundsOf } from "@/features/maps/radar-space";
import { useRadarSpaceContext } from "@/features/maps/radar-space-context";
import {
  draggedDrawingOf,
  editedLabelOf,
  extendStroke,
  replaceDrawing,
  saveLabel,
} from "./drawing-changes";
import { fontSizeOf, fraction, gripRadius, handleAt } from "./drawing-geometry";
import { Gesture, idle } from "./drawing-gesture";
import { useGesture } from "./use-gesture";

const drawingStyle = (
  drawing: Drawing,
  { tool, selected }: { readonly tool: Tool; readonly selected: boolean },
): React.CSSProperties => {
  const canEdit = tool === "Select" || (tool === "Text" && Drawing.guards.Text(drawing));
  const selectionCursor = tool === "Select" && selected ? "move" : "pointer";
  const editEvents = canEdit ? "all" : "none";

  return {
    pointerEvents: tool === "Erase" ? "visiblePainted" : editEvents,
    cursor: tool === "Text" ? "text" : selectionCursor,
    touchAction: "none",
  };
};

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

  return Drawing.match(drawing, {
    Text: (drawing) => <Label drawing={drawing} handleScale={handleScale} />,
    Pen: (drawing) => (
      <polyline
        points={pipe(
          drawing.points,
          Array.map(({ x, y }) => `${x * width},${y * height}`),
          Array.join(" "),
        )}
        fill="none"
        stroke={color}
        strokeWidth={6}
        style={{ filter: handleScale === undefined ? undefined : "drop-shadow(0 0 4px #ff9800)" }}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    ),
    Arrow: (drawing) => (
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
    ),
  });
}

const pointOf = (event: MouseEvent<SVGRectElement>): RadarPoint => {
  const rect = event.currentTarget.getBoundingClientRect();

  return {
    x: fraction((event.clientX - rect.left) / rect.width),
    y: fraction((event.clientY - rect.top) / rect.height),
  };
};

function Label({
  drawing,
  onFinish,
  handleScale,
}: {
  drawing: LabelDraft;
  onFinish?: (text: string) => void;
  handleScale?: number | undefined;
}) {
  const size = fontSizeOf(drawing);
  const { width, height } = useRadarSpaceContext();
  const ref = useRef<HTMLDivElement>(null);
  const editing = onFinish !== undefined;
  useLayoutEffect(() => {
    const label = ref.current;
    if (!editing || !label) {
      return;
    }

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
          className="w-max min-w-[2px] font-bold whitespace-pre outline-none"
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
            if (event.nativeEvent.isComposing) {
              return;
            }

            if (event.key === "Enter" || event.key === "Escape") {
              event.preventDefault();
              if (event.key === "Escape") {
                event.currentTarget.textContent = drawing.text;
              }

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

export function DrawingCanvas({
  radarId,
  drawings,
  tool,
  color,
  onChange,
  onLineAtLimitChange,
}: {
  radarId: string;
  drawings: Drawings;
  tool: Tool;
  color: string;
  onChange: (drawings: Drawings) => void;
  onLineAtLimitChange: (atLimit: boolean) => void;
}) {
  const map = useMap();
  const [zoom, setZoom] = useState(() => map.getZoom());
  useMapEvent("zoomend", () => setZoom(map.getZoom()));
  const [selected, setSelected] = useState(Option.none<Drawing>());
  const isSelected = (drawing: Drawing) => Option.exists(selected, (item) => item === drawing);
  const selectable = tool === "Select";
  const handleScale = map.getZoomScale(0, zoom);
  const space = useRadarSpaceContext();
  const { gesture, latest, setGesture, endGesture } = useGesture();
  const editingLabel = Gesture.guards.EditingLabel(gesture);

  useEffect(() => {
    if (!selectable || Option.isNone(selected) || editingLabel) {
      return;
    }

    const clear = (event: KeyboardEvent) => {
      if (event.key !== "Escape") {
        return;
      }

      endGesture(Gesture.guards.Dragging);
      setSelected(Option.none());
    };

    document.addEventListener("keydown", clear);

    return () => document.removeEventListener("keydown", clear);
  }, [selectable, selected, editingLabel, endGesture]);

  const dragDrawing = (event: PointerEvent<SVGGElement>, finish: boolean) => {
    const current = latest.current;
    const bounds = event.currentTarget.ownerSVGElement?.getBoundingClientRect();
    if (
      !Gesture.guards.Dragging(current) ||
      current.pointerId !== event.pointerId ||
      !bounds?.width ||
      !bounds.height
    ) {
      return;
    }

    const nextDrawing = draggedDrawingOf(current, { pointer: event, canvas: bounds });

    if (!finish) {
      setGesture(Gesture.cases.Dragging.make({ ...current, next: nextDrawing }));
    } else {
      setGesture(idle);

      if (nextDrawing !== current.original) {
        setSelected(Option.some(nextDrawing));
        onChange(replaceDrawing(drawings, { previous: current.original, next: nextDrawing }));
      }
    }
  };

  const editLabel = (label: LabelDraft) => {
    setGesture(Gesture.cases.EditingLabel.make({ label }));
  };

  const finishLabel = (text: string) => {
    const current = latest.current;
    if (!Gesture.guards.EditingLabel(current)) {
      return;
    }

    setGesture(idle);
    const nextLabel = editedLabelOf(current.label, text);
    if (Option.isNone(nextLabel)) {
      return;
    }

    if (selectable) {
      setSelected(nextLabel);
    }

    onChange(saveLabel(drawings, { label: current.label, next: nextLabel.value }));
  };

  const active = tool !== "Pan";

  useEffect(() => {
    if (!active) {
      return;
    }

    const handlers = Array.filter([map.dragging, map.touchZoom, map.doubleClickZoom], (handler) =>
      handler.enabled(),
    );
    for (const handler of handlers) {
      handler.disable();
    }

    return () => {
      for (const handler of handlers) {
        handler.enable();
      }
    };
  }, [active, map]);

  const style = { radarId: RadarId.make(radarId), color };

  const move = (event: PointerEvent<SVGRectElement>, finish: boolean) => {
    const current = latest.current;
    if (!Gesture.guards.Stroking(current) || current.pointerId !== event.pointerId) {
      return;
    }

    const { points, drawing } = extendStroke(current.points, { to: pointOf(event), tool, style });

    if (tool === "Pen" && points.length >= drawingLimits.points) {
      onLineAtLimitChange(true);
    }

    if (finish) {
      setGesture(idle);
      onChange([...drawings, drawing]);
    } else {
      setGesture(
        Gesture.cases.Stroking.make({ pointerId: current.pointerId, points, preview: drawing }),
      );
    }
  };

  const visibleDrawings = pipe(
    drawings,
    Array.map((drawing, index) => ({ drawing, index })),
    Array.filter(
      ({ drawing }) => drawing.radarId === radarId && !(editingLabel && gesture.label === drawing),
    ),
  );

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
          onPointerDown={() => setSelected(Option.none())}
        />
      )}
      {tool === "Text" && (
        <rect
          width="100%"
          height="100%"
          fill="transparent"
          style={{ pointerEvents: "all", cursor: "text" }}
          onClick={(event) => {
            if (drawings.length < drawingLimits.drawings) {
              editLabel({ ...style, at: pointOf(event), text: "" });
            }
          }}
        />
      )}
      {Array.map(visibleDrawings, ({ drawing, index: i }) => (
        <g
          key={i}
          style={drawingStyle(drawing, { tool, selected: isSelected(drawing) })}
          onClick={() => {
            if (tool === "Text" && Drawing.guards.Text(drawing)) {
              editLabel(drawing);
            }
          }}
          onDoubleClick={() => {
            if (selectable && Drawing.guards.Text(drawing)) {
              editLabel(drawing);
            }
          }}
          onPointerDown={(event) => {
            if (event.button !== 0 || !event.isPrimary) {
              return;
            }

            if (tool === "Erase") {
              onChange(Array.filter(drawings, (_, index) => index !== i));
            }

            if (!selectable) {
              return;
            }

            setSelected(Option.some(drawing));
            event.currentTarget.setPointerCapture(event.pointerId);

            const handle = handleAt(event, {
              drawing,
              selected: isSelected(drawing),
            });

            setGesture(
              Gesture.cases.Dragging.make({
                pointerId: event.pointerId,
                original: drawing,
                next: drawing,
                handle,
                x: event.clientX,
                y: event.clientY,
              }),
            );
          }}
          onPointerMove={(event) => dragDrawing(event, false)}
          onPointerUp={(event) => dragDrawing(event, true)}
          onLostPointerCapture={() => endGesture(Gesture.guards.Dragging)}
        >
          <Shape
            selectable={selectable}
            handleScale={isSelected(drawing) ? handleScale : undefined}
            drawing={
              Gesture.guards.Dragging(gesture) && gesture.original === drawing
                ? gesture.next
                : drawing
            }
          />
        </g>
      ))}
      {Gesture.guards.Stroking(gesture) && gesture.preview && <Shape drawing={gesture.preview} />}
      {Gesture.guards.EditingLabel(gesture) && (
        <Label drawing={gesture.label} onFinish={finishLabel} />
      )}
      {(tool === "Arrow" || tool === "Pen") && (
        <rect
          width="100%"
          height="100%"
          fill="transparent"
          style={{ pointerEvents: "all", touchAction: "none", cursor: "crosshair" }}
          onPointerDown={(event) => {
            if (
              event.button !== 0 ||
              !event.isPrimary ||
              drawings.length >= drawingLimits.drawings
            ) {
              return;
            }

            onLineAtLimitChange(false);
            const at = pointOf(event);
            event.currentTarget.setPointerCapture(event.pointerId);
            setGesture(Gesture.cases.Stroking.make({ pointerId: event.pointerId, points: [at] }));
          }}
          onPointerMove={(event) => move(event, false)}
          onPointerUp={(event) => move(event, true)}
          onLostPointerCapture={() => endGesture(Gesture.guards.Stroking)}
        />
      )}
    </SVGOverlay>
  );
}

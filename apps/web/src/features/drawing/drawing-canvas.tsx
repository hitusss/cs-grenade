import type { Drawings } from "@cs-grenade/contracts/drawing";
import type { PointerEvent } from "react";
import type { LabelDraft } from "./drawing-gesture";
import type { Tool } from "./use-drawing";

import { Array, Option, pipe } from "effect";
import { useEffect, useState } from "react";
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
import { handleAt, pointOf } from "./drawing-geometry";
import { Gesture, idle } from "./drawing-gesture";
import { DrawingLabel } from "./drawing-label";
import { DrawingShape } from "./drawing-shape";
import { drawingStyleOf } from "./drawing-style";
import { useGesture } from "./use-gesture";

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
        Gesture.cases.Stroking.make({
          pointerId: current.pointerId,
          points,
          preview: Option.some(drawing),
        }),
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
          style={drawingStyleOf(drawing, { tool, selected: isSelected(drawing) })}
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
          <DrawingShape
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
      {Gesture.guards.Stroking(gesture) && Option.isSome(gesture.preview) && (
        <DrawingShape drawing={gesture.preview.value} />
      )}
      {Gesture.guards.EditingLabel(gesture) && (
        <DrawingLabel drawing={gesture.label} onFinish={finishLabel} />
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
            setGesture(
              Gesture.cases.Stroking.make({
                pointerId: event.pointerId,
                points: [at],
                preview: Option.none(),
              }),
            );
          }}
          onPointerMove={(event) => move(event, false)}
          onPointerUp={(event) => move(event, true)}
          onLostPointerCapture={() => endGesture(Gesture.guards.Stroking)}
        />
      )}
    </SVGOverlay>
  );
}

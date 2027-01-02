import { Array, pipe } from "effect";
import { useId } from "react";

import { Drawing } from "@cs-grenade/contracts/drawing";

import { useRadarSpaceContext } from "@/features/maps/radar-space-context";
import { gripRadius } from "./drawing-geometry";
import { DrawingLabel } from "./drawing-label";

export function DrawingShape({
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
    Text: (drawing) => <DrawingLabel drawing={drawing} handleScale={handleScale} />,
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

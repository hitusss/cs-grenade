import type { DrawingControls } from "./use-drawing";

import { Array } from "effect";
import {
  EraserIcon,
  HandIcon,
  MousePointer2Icon,
  MoveUpRightIcon,
  PencilIcon,
  RedoIcon,
  TypeIcon,
  UndoIcon,
} from "lucide-react";

import { drawingLimits } from "@cs-grenade/contracts/drawing";

import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { formatNumber } from "@/lib/format-number";
import { tools } from "./use-drawing";

const toolIcons = {
  Pan: HandIcon,
  Select: MousePointer2Icon,
  Pen: PencilIcon,
  Arrow: MoveUpRightIcon,
  Text: TypeIcon,
  Erase: EraserIcon,
};

interface DrawingToolbarProps extends DrawingControls {
  multipleRadars: boolean;
}

export function DrawingToolbar({
  tool,
  setTool,
  color,
  setColor,
  undo,
  redo,
  atLimit,
  lineAtLimit,
  multipleRadars,
}: DrawingToolbarProps) {
  return (
    <div
      role="group"
      aria-label="Drawing tools"
      className={`absolute left-1/2 z-10 flex w-max max-w-[calc(100%-6rem)] -translate-x-1/2 flex-col gap-1 rounded-lg border bg-popover p-1 text-popover-foreground shadow-md ${multipleRadars ? "top-14 @min-[49rem]:top-3" : "top-3"}`}
    >
      <div className="flex flex-wrap items-center justify-center gap-1">
        <input
          type="color"
          aria-label="Drawing color"
          title="Drawing color"
          value={color}
          onChange={(event) => setColor(event.target.value)}
          className="size-7 cursor-pointer overflow-hidden rounded-md border bg-transparent p-0 [&::-webkit-color-swatch]:border-0 [&::-webkit-color-swatch-wrapper]:p-0"
        />
        <Separator orientation="vertical" className="mx-1 my-1" />
        {Array.map(tools, (name) => {
          const Icon = toolIcons[name];

          return (
            <Button
              key={name}
              title={name}
              aria-label={name}
              aria-pressed={name === tool}
              size="icon"
              variant={name === tool ? "default" : "outline"}
              onClick={() => setTool(name)}
            >
              <Icon />
            </Button>
          );
        })}
        <Separator orientation="vertical" className="mx-1 my-1" />
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="icon"
            title="Undo Drawing"
            aria-label="Undo Drawing"
            disabled={!undo}
            onClick={undo}
          >
            <UndoIcon />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            title="Redo Drawing"
            aria-label="Redo Drawing"
            disabled={!redo}
            onClick={redo}
          >
            <RedoIcon />
          </Button>
        </div>
      </div>
      {atLimit && (
        <p role="alert">
          You reached the limit of {drawingLimits.drawings} Drawings. Erase a Drawing before adding
          more.
        </p>
      )}
      {lineAtLimit && (
        <p role="alert">
          This Pen line stopped because it reached the limit of {formatNumber(drawingLimits.points)}{" "}
          points. Start a new line to continue.
        </p>
      )}
    </div>
  );
}

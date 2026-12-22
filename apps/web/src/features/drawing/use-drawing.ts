import type { Drawings } from "@cs-grenade/contracts/drawing";

import { Array, Option } from "effect";
import { useState } from "react";

import { drawingLimits } from "@cs-grenade/contracts/drawing";

export const tools = ["Pan", "Select", "Pen", "Arrow", "Text", "Erase"] as const;
export type Tool = (typeof tools)[number];

export interface DrawingControls {
  tool: Tool;
  setTool: (tool: Tool) => void;
  color: string;
  setColor: (color: string) => void;
  undo: (() => void) | undefined;
  redo: (() => void) | undefined;
  atLimit: boolean;
}

export function useDrawing(drawings: Drawings, onChange?: (next: Drawings) => void) {
  const [tool, setTool] = useState<Tool>("Pan");
  const [color, setColor] = useState("#ffffff");
  const [past, setPast] = useState<Drawings[]>([]);
  const [future, setFuture] = useState<Drawings[]>([]);
  const activeTool = onChange ? tool : "Pan";

  function change(next: Drawings) {
    if (!onChange) {
      return;
    }

    setPast([...Array.takeRight(past, 49), drawings]);
    setFuture([]);
    onChange(next);
  }

  function undo() {
    const last = Array.last(past);
    if (Option.isNone(last) || !onChange) {
      return;
    }

    setFuture([...future, drawings]);
    setPast(Array.dropRight(past, 1));
    onChange(last.value);
  }

  function redo() {
    const last = Array.last(future);
    if (Option.isNone(last) || !onChange) {
      return;
    }

    setPast([...past, drawings]);
    setFuture(Array.dropRight(future, 1));
    onChange(last.value);
  }

  return {
    panning: activeTool === "Pan",
    overlay: { drawings, tool: activeTool, color, onChange: change },
    toolbar: onChange && {
      tool,
      setTool,
      color,
      setColor,
      undo: Array.isArrayNonEmpty(past) ? undo : undefined,
      redo: Array.isArrayNonEmpty(future) ? redo : undefined,
      atLimit: drawings.length >= drawingLimits.drawings,
    },
  };
}

import type { Drawing, Drawings } from "@cs-grenade/contracts/drawing";

import { useState } from "react";

import { drawingLimits } from "@cs-grenade/contracts/drawing";

export type Tool = Drawing["_tag"] | "Pan" | "Select" | "Erase";

export function useDrawing(drawings: Drawings, onChange?: (next: Drawings) => void) {
  const [tool, setTool] = useState<Tool>("Pan");
  const [color, setColor] = useState("#ffffff");
  const [past, setPast] = useState<Drawings[]>([]);
  const [future, setFuture] = useState<Drawings[]>([]);
  const activeTool = onChange ? tool : "Pan";

  function change(next: Drawings) {
    if (!onChange) return;
    setPast([...past.slice(-49), drawings]);
    setFuture([]);
    onChange(next);
  }

  function undo() {
    const last = past.at(-1);
    if (!last || !onChange) return;
    setFuture([...future, drawings]);
    setPast(past.slice(0, -1));
    onChange(last);
  }

  function redo() {
    const last = future.at(-1);
    if (!last || !onChange) return;
    setPast([...past, drawings]);
    setFuture(future.slice(0, -1));
    onChange(last);
  }

  return {
    panning: activeTool === "Pan",
    overlay: { drawings, tool: activeTool, color, onChange: change },
    toolbar: onChange && {
      tool,
      setTool,
      color,
      setColor,
      undo: past.length ? undo : undefined,
      redo: future.length ? redo : undefined,
      atLimit: drawings.length >= drawingLimits.drawings,
    },
  };
}

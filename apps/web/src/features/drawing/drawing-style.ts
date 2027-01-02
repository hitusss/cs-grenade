import type { CSSProperties } from "react";
import type { Tool } from "./use-drawing";

import { Drawing } from "@cs-grenade/contracts/drawing";

export const drawingStyleOf = (
  drawing: Drawing,
  { tool, selected }: { readonly tool: Tool; readonly selected: boolean },
): CSSProperties => {
  const canEdit = tool === "Select" || (tool === "Text" && Drawing.guards.Text(drawing));
  const selectionCursor = tool === "Select" && selected ? "move" : "pointer";
  const editEvents = canEdit ? "all" : "none";

  return {
    pointerEvents: tool === "Erase" ? "visiblePainted" : editEvents,
    cursor: tool === "Text" ? "text" : selectionCursor,
    touchAction: "none",
  };
};

import type { LabelDraft } from "./drawing-gesture";

import { useLayoutEffect, useRef } from "react";

import { drawingLimits } from "@cs-grenade/contracts/drawing";

import { useRadarSpaceContext } from "@/features/maps/radar-space-context";
import { fontSizeOf } from "./drawing-geometry";

export function DrawingLabel({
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

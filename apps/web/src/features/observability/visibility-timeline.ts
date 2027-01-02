import { Array, Option } from "effect";

interface Interaction {
  readonly startTime: number;
  readonly duration: number;
}

export interface VisibilityTimeline {
  readonly wasHiddenDuring: (interaction: Interaction) => boolean;
}

export const visibilityTimeline = (signal: AbortSignal): VisibilityTimeline => {
  const isHidden = () => document.visibilityState === "hidden";
  const changes = [{ hidden: isHidden(), sinceMs: 0 }];
  document.addEventListener(
    "visibilitychange",
    () => {
      changes.push({ hidden: isHidden(), sinceMs: performance.now() });
    },
    { signal },
  );

  return {
    wasHiddenDuring: ({ startTime, duration }) => {
      const atStart = Array.findLast(changes, ({ sinceMs }) => sinceMs <= startTime);
      const wentHidden = Array.some(
        changes,
        ({ hidden, sinceMs }) => hidden && sinceMs > startTime && sinceMs < startTime + duration,
      );

      return wentHidden || Option.exists(atStart, ({ hidden }) => hidden);
    },
  };
};

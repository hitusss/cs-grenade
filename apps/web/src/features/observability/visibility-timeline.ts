import { Array, Option } from "effect";

interface Interaction {
  readonly startTime: number;
  readonly duration: number;
}

interface VisibilityTimeline {
  readonly wasHiddenDuring: (interaction: Interaction) => boolean;
}

export const visibilityTimeline = (signal: AbortSignal): VisibilityTimeline => {
  const isHidden = () => document.visibilityState === "hidden";
  const changes = [{ hidden: isHidden(), sinceMillis: 0 }];
  document.addEventListener(
    "visibilitychange",
    () => {
      changes.push({ hidden: isHidden(), sinceMillis: performance.now() });
    },
    { signal },
  );

  return {
    wasHiddenDuring: ({ startTime, duration }) => {
      const atStart = Array.findLast(changes, ({ sinceMillis }) => sinceMillis <= startTime);
      const wentHidden = Array.some(
        changes,
        ({ hidden, sinceMillis }) =>
          hidden && sinceMillis > startTime && sinceMillis < startTime + duration,
      );

      return wentHidden || Option.exists(atStart, ({ hidden }) => hidden);
    },
  };
};

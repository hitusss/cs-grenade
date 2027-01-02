import type { Gesture } from "./drawing-gesture";

import { useCallback, useRef, useState } from "react";

import { idle } from "./drawing-gesture";

export function useGesture() {
  const latest = useRef<Gesture>(idle);
  const [gesture, setRendered] = useState<Gesture>(idle);
  const setGesture = useCallback((next: Gesture) => {
    latest.current = next;
    setRendered(next);
  }, []);
  const endGesture = useCallback(
    (ends: (gesture: Gesture) => boolean) => {
      if (ends(latest.current)) {
        setGesture(idle);
      }
    },
    [setGesture],
  );

  return { gesture, latest, setGesture, endGesture };
}

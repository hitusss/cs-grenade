import { useCallback, useRef, useState } from "react";

import { Gesture, idle } from "./drawing-gesture";

export function useGesture() {
  const latest = useRef<Gesture>(idle);
  const [gesture, setRendered] = useState<Gesture>(idle);
  const setGesture = useCallback((next: Gesture) => {
    latest.current = next;
    setRendered(next);
  }, []);
  const endGesture = useCallback(
    (tag: Exclude<Gesture["_tag"], "Idle">) => {
      if (latest.current._tag === tag) {
        setGesture(idle);
      }
    },
    [setGesture],
  );

  return { gesture, latest, setGesture, endGesture };
}

import { Effect } from "effect";
import { useCallback, useLayoutEffect, useRef } from "react";

export function useLifetime(scope?: string | boolean) {
  const lifetime = useRef<AbortSignal | null>(null);

  useLayoutEffect(() => {
    const controller = new AbortController();
    lifetime.current = controller.signal;

    return () => {
      lifetime.current = null;
      controller.abort();
    };
  }, [scope]);

  const run = useCallback(<A, E>(effect: Effect.Effect<A, E>) => {
    if (lifetime.current) {
      Effect.runFork(effect, { signal: lifetime.current });
    }
  }, []);

  return { lifetime, run };
}

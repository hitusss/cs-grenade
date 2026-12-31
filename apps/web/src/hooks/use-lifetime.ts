import { useLayoutEffect, useRef } from "react";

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

  return lifetime;
}

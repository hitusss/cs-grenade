import * as Effect from "effect/Effect";
import * as Schedule from "effect/Schedule";
import { useEffect, useState } from "react";

import { recordBrowserEvent } from "@/features/observability/browser";
import { ApiClient, runtime } from "@/lib/api";

export type ApiStatus = "checking" | "ok" | "unavailable";

export function useApiStatus(): ApiStatus {
  const [status, setStatus] = useState<ApiStatus>("checking");
  useEffect(() => {
    const abort = new AbortController();
    const poll = ApiClient.use((api) => api.system.health()).pipe(
      Effect.match({
        onSuccess: () => setStatus("ok"),
        onFailure: () => setStatus("unavailable"),
      }),
      Effect.repeat(Schedule.spaced("30 seconds")),
      Effect.tapDefect(() =>
        Effect.sync(() => recordBrowserEvent({ type: "exception", kind: "error" })),
      ),
    );
    runtime.runFork(poll, { signal: abort.signal });
    return () => abort.abort();
  }, []);
  return status;
}

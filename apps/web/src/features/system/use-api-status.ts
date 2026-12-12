import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Schedule from "effect/Schedule";
import { useEffect, useState } from "react";

import { ApiClient, runtime } from "@/lib/api";

export type ApiStatus = "checking" | "ok" | "unavailable";

/** Whether the API answers its health check, checked now and every 30 seconds after. */
export function useApiStatus(): ApiStatus {
  const [status, setStatus] = useState<ApiStatus>("checking");
  useEffect(() => {
    const abort = new AbortController();
    void ApiClient.use((api) => api.system.health()).pipe(
      Effect.matchCause({
        onSuccess: () => setStatus("ok"),
        onFailure: (cause) => {
          if (!Cause.hasInterruptsOnly(cause)) setStatus("unavailable");
        },
      }),
      Effect.repeat(Schedule.spaced("30 seconds")),
      (effect) => runtime.runPromiseExit(effect, { signal: abort.signal }),
    );
    return () => abort.abort();
  }, []);
  return status;
}

import { Effect, Schedule, Schema } from "effect";
import { useEffect, useState } from "react";

import { BrowserEvent } from "@cs-grenade/contracts/observability";

import { recordBrowserEvent } from "@/features/observability/browser";
import { ApiClient, runtime } from "@/lib/api";

export const ApiStatus = Schema.TaggedUnion({
  Checking: {},
  Available: {},
  Unreachable: {},
  InvalidResponse: {},
});
export type ApiStatus = typeof ApiStatus.Type;

export function useApiStatus(): ApiStatus {
  const [status, setStatus] = useState<ApiStatus>(() => ApiStatus.cases.Checking.make({}));
  useEffect(() => {
    const abort = new AbortController();
    const poll = ApiClient.use((api) => api.system.health()).pipe(
      Effect.map(() => ApiStatus.cases.Available.make({})),
      Effect.catchTags({
        HttpClientError: () => Effect.succeed(ApiStatus.cases.Unreachable.make({})),
        SchemaError: () => Effect.succeed(ApiStatus.cases.InvalidResponse.make({})),
      }),
      Effect.map(setStatus),
      Effect.repeat(Schedule.spaced("30 seconds")),
      Effect.tapDefect(() =>
        Effect.sync(() => recordBrowserEvent(BrowserEvent.cases.exception.make({ kind: "error" }))),
      ),
    );
    runtime.runFork(poll, { signal: abort.signal });

    return () => abort.abort();
  }, []);

  return status;
}

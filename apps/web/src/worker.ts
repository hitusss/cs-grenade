import start from "@tanstack/react-start/server-entry";
import * as Effect from "effect/Effect";

import { browserTelemetryPath } from "@cs-grenade/contracts/observability";
import { runRequest, traceparent, workerTelemetry, type Lifetime } from "@cs-grenade/observability";

import { collectBrowserTelemetry, type BrowserBindings } from "@/features/observability/collect";

const telemetry = workerTelemetry("web");

interface WebBindings extends BrowserBindings {
  SERVER: { fetch(request: Request): Promise<Response> };
}

export default {
  fetch(request: Request, env: WebBindings, context: Lifetime) {
    const path = new URL(request.url).pathname;
    if (path === browserTelemetryPath) return collectBrowserTelemetry(request, env, context);
    const api = path.startsWith("/api/");
    return runRequest(telemetry, env, context, request, api ? "/api/*" : "ssr", (span) =>
      Effect.promise(async () => {
        if (!api) return start.fetch(request);
        const headers = new Headers(request.headers);
        headers.set("traceparent", traceparent(span));
        for (const key of [
          "tracestate",
          "baggage",
          "b3",
          "x-b3-traceid",
          "x-b3-spanid",
          "x-b3-sampled",
          "x-b3-flags",
        ]) {
          headers.delete(key);
        }
        return env.SERVER.fetch(new Request(request, { headers }));
      }),
    );
  },
};

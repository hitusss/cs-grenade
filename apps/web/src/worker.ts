import start from "@tanstack/react-start/server-entry";
import * as Effect from "effect/Effect";

import {
  runRequest,
  traceparent,
  workerTelemetry,
  type Lifetime,
  type TelemetryBindings,
} from "@cs-grenade/observability";

const telemetry = workerTelemetry("web");

interface WebBindings extends TelemetryBindings {
  SERVER: { fetch(request: Request): Promise<Response> };
}

export default {
  fetch(request: Request, env: WebBindings, context: Lifetime) {
    const api = new URL(request.url).pathname.startsWith("/api/");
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

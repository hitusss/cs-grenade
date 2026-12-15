import start from "@tanstack/react-start/server-entry";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { browserTelemetryPath } from "@cs-grenade/contracts/observability";
import { runRequest, traceparent, workerTelemetry, type Lifetime } from "@cs-grenade/observability";

import { collectBrowserTelemetry, type BrowserBindings } from "@/features/observability/collect";

const operations = { render: "Web.render", forward: "Web.forward" };
const telemetry = workerTelemetry("web", { operations: Object.values(operations) });

interface WebBindings extends BrowserBindings {
  SERVER: { fetch(request: Request): Promise<Response> };
}

class WebRequestError extends Schema.TaggedError<
  WebRequestError,
  { readonly brand: unique symbol }
>()("WebRequestError", { operation: Schema.String, cause: Schema.Defect() }) {}

const render = Effect.fn(operations.render)(function* (request: Request) {
  return yield* Effect.tryPromise({
    try: async () => start.fetch(request),
    catch: (cause) => new WebRequestError({ operation: operations.render, cause }),
  });
});

const forward = Effect.fn(operations.forward)(function* (
  request: Request,
  server: WebBindings["SERVER"],
  parent: string,
) {
  const headers = new Headers(request.headers);
  headers.set("traceparent", parent);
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
  return yield* Effect.tryPromise({
    try: () => server.fetch(new Request(request, { headers })),
    catch: (cause) => new WebRequestError({ operation: operations.forward, cause }),
  });
});

export default {
  fetch(request: Request, env: WebBindings, context: Lifetime) {
    const path = new URL(request.url).pathname;
    if (path === browserTelemetryPath) return collectBrowserTelemetry(request, env, context);
    const api = path.startsWith("/api/");
    return runRequest(telemetry, env, context, request, api ? "/api/*" : "ssr", (span) =>
      api ? forward(request, env.SERVER, traceparent(span)) : render(request),
    );
  },
};

import start from "@tanstack/react-start/server-entry";
import { Effect, Schema } from "effect";

import { browserTelemetryPath } from "@cs-grenade/contracts/observability";
import { runRequest, traceparent, workerTelemetry, type Lifetime } from "@cs-grenade/observability";

import { collectBrowserTelemetry, type BrowserBindings } from "@/features/observability/collect";
import { web } from "@/telemetry-names";

const { operations } = web;

interface WebBindings extends BrowserBindings {
  SERVER: { fetch(request: Request): Promise<Response> };
}

class RenderFailed extends Schema.TaggedError<RenderFailed, { readonly brand: unique symbol }>()(
  "RenderFailed",
  { cause: Schema.Defect() },
) {}

class ServerUnreachable extends Schema.TaggedError<
  ServerUnreachable,
  { readonly brand: unique symbol }
>()("ServerUnreachable", { cause: Schema.Defect() }) {}

const telemetry = workerTelemetry("web", {
  operations: Object.values(operations),
  errors: {
    [RenderFailed.identifier]: "rendering",
    [ServerUnreachable.identifier]: "upstream",
  },
});

const render = Effect.fn(operations.render)(function* (request: Request) {
  return yield* Effect.tryPromise({
    try: async () => start.fetch(request),
    catch: (cause) => new RenderFailed({ cause }),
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
    catch: (cause) => new ServerUnreachable({ cause }),
  });
});

export default {
  fetch(request: Request, env: WebBindings, context: Lifetime) {
    const path = new URL(request.url).pathname;
    if (path === browserTelemetryPath) return collectBrowserTelemetry(request, env, context);
    const api = path.startsWith("/api/");
    return runRequest(
      telemetry,
      env,
      context,
      request,
      api ? "/api/*" : "ssr",
      (span): Effect.Effect<Response, RenderFailed | ServerUnreachable> =>
        api ? forward(request, env.SERVER, traceparent(span)) : render(request),
    );
  },
};

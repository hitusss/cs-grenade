import start from "@tanstack/react-start/server-entry";
import { Effect, Record, Schema } from "effect";

import { browserTelemetryPath } from "@cs-grenade/contracts/observability";
import {
  runRequest,
  traceparentOf,
  workerTelemetry,
  type Lifetime,
} from "@cs-grenade/observability";

import { collectBrowserTelemetry, type BrowserBindings } from "@/features/observability/collect";
import { web } from "@/telemetry-names";

const { operations } = web;

interface Server {
  fetch(request: globalThis.Request): Promise<Response>;
}

interface WebBindings extends BrowserBindings {
  SERVER: Server;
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
  operations: Record.values(operations),
  errors: {
    [RenderFailed.identifier]: "rendering",
    [ServerUnreachable.identifier]: "upstream",
  },
});

const render = Effect.fn(operations.render)(function* (request: globalThis.Request) {
  return yield* Effect.tryPromise({
    try: async () => start.fetch(request),
    catch: (cause) => new RenderFailed({ cause }),
  });
});

const forward = Effect.fn(operations.forward)(function* (
  request: globalThis.Request,
  { server, parent }: { readonly server: Server; readonly parent: string },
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
    try: () => server.fetch(new globalThis.Request(request, { headers })),
    catch: (cause) => new ServerUnreachable({ cause }),
  });
});

export default {
  fetch(request: globalThis.Request, env: WebBindings, context: Lifetime) {
    const path = new URL(request.url).pathname;
    if (path === browserTelemetryPath) {
      return collectBrowserTelemetry(request, { env, lifetime: context });
    }

    const api = path.startsWith("/api/");

    return runRequest(telemetry, {
      env,
      lifetime: context,
      request,
      route: api ? "/api/*" : "ssr",
      handle: (span): Effect.Effect<Response, RenderFailed | ServerUnreachable> =>
        api
          ? forward(request, { server: env.SERVER, parent: traceparentOf(span) })
          : render(request),
    });
  },
};

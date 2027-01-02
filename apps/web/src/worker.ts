import type { Lifetime } from "@cs-grenade/observability";
import type { BrowserBindings } from "@/features/observability/collect";
import type { Server } from "@/lib/forward-to-server";

import start from "@tanstack/react-start/server-entry";
import { Effect, Record, Schema } from "effect";

import { browserTelemetryPath } from "@cs-grenade/contracts/observability";
import { healthPath } from "@cs-grenade/contracts/system";
import { runRequest, stopOnDisconnect } from "@cs-grenade/observability";
import { workerTelemetry } from "@cs-grenade/observability/policy";

import { collectBrowserTelemetry } from "@/features/observability/collect";
import { forwardToServer, ServerUnreachable } from "@/lib/forward-to-server";
import { web } from "./telemetry-names";

interface WebBindings extends BrowserBindings {
  readonly SERVER: Server;
}

class RenderFailed extends Schema.TaggedError<RenderFailed, { readonly brand: unique symbol }>()(
  "RenderFailed",
  { cause: Schema.Defect() },
) {}

const telemetry = workerTelemetry("web", {
  fields: Record.values(web.fields),
  messages: Record.values(web.messages),
  errors: {
    [RenderFailed.identifier]: "rendering",
    [ServerUnreachable.identifier]: "upstream",
  },
});

const render = Effect.fn("Web.render")(function* (request: globalThis.Request) {
  return yield* Effect.tryPromise({
    try: async () => start.fetch(request),
    catch: (cause) => new RenderFailed({ cause }),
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
      traced: path !== healthPath,
      handle: (span) => {
        const response: Effect.Effect<Response, RenderFailed | ServerUnreachable> = api
          ? forwardToServer(request, { server: env.SERVER, span })
          : render(request);

        return stopOnDisconnect(request)(response);
      },
    });
  },
};

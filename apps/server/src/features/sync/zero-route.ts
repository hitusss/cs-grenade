import * as Config from "effect/Config";
import * as Effect from "effect/Effect";

import { operations } from "@/telemetry-names";
import { SyncError } from "./handlers.ts";

const connectPath = /^\/api\/sync\/v\d+\/connect$/;

interface ZeroCacheNamespace {
  getByName(name: string): { fetch(request: Request, init: RequestInit): Promise<Response> };
}

const forward = Effect.fn(operations.forward)(function* (
  request: Request,
  zeroCache: ZeroCacheNamespace,
  traceparent?: string,
) {
  if (request.method !== "GET" || request.headers.get("upgrade")?.toLowerCase() !== "websocket") {
    return new Response("Expected a WebSocket upgrade", { status: 426 });
  }
  const app = yield* Config.URL("BETTER_AUTH_URL");
  if (request.headers.get("origin") !== app.origin) {
    return new Response("Unexpected Origin", { status: 403 });
  }
  const headers = new Headers(request.headers);
  if (traceparent) headers.set("traceparent", traceparent);
  return yield* Effect.tryPromise({
    try: (signal) => zeroCache.getByName("primary").fetch(request, { headers, signal }),
    catch: (cause) => new SyncError({ cause }),
  });
});

export const routeToZeroCache = (
  request: Request,
  zeroCache: ZeroCacheNamespace,
  traceparent?: string,
) =>
  connectPath.test(new URL(request.url).pathname)
    ? forward(request, zeroCache, traceparent)
    : undefined;

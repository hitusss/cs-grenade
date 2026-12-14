import type { ZeroCache } from "./zero-cache.ts";

const connectPath = /^\/api\/sync\/v\d+\/connect$/;

export const routeToZeroCache = (
  request: Request,
  zeroCache: DurableObjectNamespace<ZeroCache>,
  appOrigin: string,
  traceparent?: string,
): Promise<Response> | Response | undefined => {
  if (!connectPath.test(new URL(request.url).pathname)) return undefined;
  if (request.method !== "GET" || request.headers.get("upgrade")?.toLowerCase() !== "websocket") {
    return new Response("Expected a WebSocket upgrade", { status: 426 });
  }
  if (request.headers.get("origin") !== appOrigin) {
    return new Response("Unexpected Origin", { status: 403 });
  }
  const headers = new Headers(request.headers);
  if (traceparent) headers.set("traceparent", traceparent);
  return zeroCache.getByName("primary").fetch(request, { headers });
};

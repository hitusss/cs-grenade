import type { ZeroCache } from "./zero-cache.ts";

const connectPath = /^\/api\/sync\/v\d+\/connect$/;

export const routeToZeroCache = (
  request: Request,
  zeroCache: DurableObjectNamespace<ZeroCache>,
  appOrigin: string,
): Promise<Response> | Response | undefined => {
  if (!connectPath.test(new URL(request.url).pathname)) return undefined;
  if (request.method !== "GET" || request.headers.get("upgrade")?.toLowerCase() !== "websocket") {
    return new Response("Expected a WebSocket upgrade", { status: 426 });
  }
  // zero-cache forwards the connection's cookies with every mutation, so only the app may connect.
  if (request.headers.get("origin") !== appOrigin) {
    return new Response("Unexpected Origin", { status: 403 });
  }
  return zeroCache.getByName("primary").fetch(request);
};

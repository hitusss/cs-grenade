/// <reference types="@cloudflare/workers-types" />

const unauthorizedCloseCode = 3000;

const protocolHeadersOf = (upgrade: globalThis.Request): globalThis.Record<string, string> => {
  const protocol = upgrade.headers.get("sec-websocket-protocol");

  return protocol === null ? {} : { "sec-websocket-protocol": protocol };
};

// Browsers hide the status of a failed WebSocket handshake, so Zero learns that the session ended
// only from an error message on an open connection.
export const refuseSignedOut = (upgrade: globalThis.Request) => {
  const { 0: client, 1: server } = new WebSocketPair();
  server.accept();
  server.send(
    JSON.stringify([
      "error",
      {
        kind: "Unauthorized",
        message: "Sync failed because there is no signed-in session. Sign in again and reconnect.",
        origin: "server",
      },
    ]),
  );
  server.close(unauthorizedCloseCode);

  return new Response(null, {
    status: 101,
    headers: protocolHeadersOf(upgrade),
    webSocket: client,
  });
};

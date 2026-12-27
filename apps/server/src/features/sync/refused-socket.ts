/// <reference types="@cloudflare/workers-types" />

const unauthorizedCloseCode = 3000;
const tryAgainLaterCloseCode = 1013;

const protocolHeadersOf = (upgrade: globalThis.Request): globalThis.Record<string, string> => {
  const protocol = upgrade.headers.get("sec-websocket-protocol");

  return protocol === null ? {} : { "sec-websocket-protocol": protocol };
};

interface Refusal {
  readonly error: { readonly kind: string; readonly message: string };
  readonly closeCode: number;
}

// Browsers hide the status of a failed WebSocket handshake, so Zero learns why it was refused only
// from an error message on an open connection.
const refuse = (upgrade: globalThis.Request, { error, closeCode }: Refusal) => {
  const { 0: client, 1: server } = new WebSocketPair();
  server.accept();
  server.send(JSON.stringify(["error", error]));
  server.close(closeCode);

  return new Response(null, {
    status: 101,
    headers: protocolHeadersOf(upgrade),
    webSocket: client,
  });
};

export const refuseSignedOut = (upgrade: globalThis.Request) => {
  const error = {
    kind: "Unauthorized",
    message: "Sync failed because there is no signed-in session. Sign in again and reconnect.",
    origin: "server",
  };

  return refuse(upgrade, { error, closeCode: unauthorizedCloseCode });
};

export const refuseTooManyConnections = (upgrade: globalThis.Request) => {
  const error = {
    kind: "ServerOverloaded",
    message: "Sync failed because too many tabs are connected. Close other CS-Grenade tabs.",
    minBackoffMs: 30_000,
  };

  return refuse(upgrade, { error, closeCode: tryAgainLaterCloseCode });
};

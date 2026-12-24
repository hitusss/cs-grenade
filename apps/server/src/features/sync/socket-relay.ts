/// <reference types="@cloudflare/workers-types" />

const connectionLost = 1011;

const close = (socket: WebSocket, { code, reason }: Pick<CloseEvent, "code" | "reason">) => {
  if (code === 1005) {
    socket.close();
  } else if (code === 1006 || code === 1015) {
    // These codes describe a lost connection and can't be sent in a Close frame.
    socket.close(connectionLost);
  } else {
    socket.close(code, reason);
  }
};

const forward = ({ from, to }: { readonly from: WebSocket; readonly to: WebSocket }) => {
  from.addEventListener("message", ({ data }) => {
    if (to.readyState === WebSocket.OPEN) {
      to.send(data);
    }
  });
  from.addEventListener("close", (event) => close(to, event));
  from.addEventListener("error", () => to.close(connectionLost));
};

export const relaySocket = (
  upgrade: Response,
  { upstream, onClosed }: { readonly upstream: WebSocket; readonly onClosed: () => void },
) => {
  const { 0: client, 1: downstream } = new WebSocketPair();
  const ended = new AbortController();
  ended.signal.addEventListener("abort", onClosed, { once: true });

  forward({ from: downstream, to: upstream });
  forward({ from: upstream, to: downstream });

  for (const socket of [downstream, upstream]) {
    socket.addEventListener("close", () => ended.abort());
    socket.addEventListener("error", () => ended.abort());
    // Workers deliver binary messages as Blobs by default, which can only be read asynchronously.
    socket.binaryType = "arraybuffer";
    socket.accept();
  }

  return new Response(null, {
    status: upgrade.status,
    headers: upgrade.headers,
    webSocket: client,
  });
};

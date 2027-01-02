/// <reference types="@cloudflare/workers-types" />

import type { ConnectionSlot } from "./connection-limits.ts";

const connectionLost = 1011;
const policyViolation = 1008;

// An event can carry these codes, but a Close frame can't.
// https://www.rfc-editor.org/rfc/rfc6455#section-7.4.1
const reservedCodes = { noStatus: 1005, abnormalClosure: 1006, tlsHandshakeFailed: 1015 };

const close = (socket: WebSocket, { code, reason }: CloseEvent) => {
  if (code === reservedCodes.noStatus) {
    socket.close();
  } else if (code === reservedCodes.abnormalClosure || code === reservedCodes.tlsHandshakeFailed) {
    socket.close(connectionLost);
  } else {
    socket.close(code, reason);
  }
};

const forward = ({
  from,
  to,
  onSent,
}: {
  readonly from: WebSocket;
  readonly to: WebSocket;
  readonly onSent?: () => void;
}) => {
  from.addEventListener("message", ({ data }) => {
    if (to.readyState === WebSocket.OPEN) {
      to.send(data);
      onSent?.();
    }
  });
  from.addEventListener("close", (event) => close(to, event));
  from.addEventListener("error", () => to.close(connectionLost));
};

export const relaySocket = (
  upgrade: Response,
  {
    upstream,
    slot,
    onClosed,
  }: {
    readonly upstream: WebSocket;
    readonly slot: ConnectionSlot;
    readonly onClosed: () => void;
  },
) => {
  const { 0: client, 1: downstream } = new WebSocketPair();
  const ended = new AbortController();
  ended.signal.addEventListener("abort", onClosed, { once: true });

  const closeWhenQueueIsFull = () => {
    if (slot.isQueueFull()) {
      for (const socket of [downstream, upstream]) {
        socket.close(
          policyViolation,
          "Sync stopped because too much data is waiting. Reload CS-Grenade.",
        );
      }
    }
  };

  forward({ from: downstream, to: upstream, onSent: closeWhenQueueIsFull });
  forward({ from: upstream, to: downstream });

  slot.attach(upstream);
  upstream.addEventListener("close", slot.release);
  upstream.addEventListener("error", slot.release);

  for (const socket of [downstream, upstream]) {
    socket.addEventListener("close", () => ended.abort());
    socket.addEventListener("error", () => ended.abort());
    // Workers deliver binary messages as Blobs by default, which can only be read asynchronously.
    // https://developers.cloudflare.com/workers/runtime-apis/websockets/#binarytype
    socket.binaryType = "arraybuffer";
    socket.accept();
  }

  return new Response(null, {
    status: upgrade.status,
    headers: upgrade.headers,
    webSocket: client,
  });
};

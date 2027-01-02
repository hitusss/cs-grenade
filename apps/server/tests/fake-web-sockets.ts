import { vi } from "vite-plus/test";

export class FakeSocket extends EventTarget {
  binaryType = "blob";
  bufferedAmount = 0;
  readyState: number = WebSocket.OPEN;
  readonly accept = vi.fn();
  readonly send = vi.fn();
  readonly close = vi.fn();

  receive(data: unknown) {
    this.dispatchEvent(new MessageEvent("message", { data }));
  }

  end({ code, reason }: { readonly code: number; readonly reason: string }) {
    this.readyState = WebSocket.CLOSED;
    this.dispatchEvent(Object.assign(new Event("close"), { code, reason }));
  }
}

export const socketPairs: globalThis.Array<{
  readonly client: FakeSocket;
  readonly downstream: FakeSocket;
}> = [];

// A standard Response accepts neither status 101 nor a WebSocket.
// https://fetch.spec.whatwg.org/#initialize-a-response
export class UpgradeResponse extends Response {
  constructor(
    body: BodyInit | null,
    {
      status = 200,
      webSocket = null,
      headers = {},
    }: Pick<ResponseInit, "status" | "headers"> & { readonly webSocket?: FakeSocket | null } = {},
  ) {
    super(body, { headers });
    Object.defineProperties(this, { status: { value: status }, webSocket: { value: webSocket } });
  }
}

export const stubWebSockets = () => {
  socketPairs.length = 0;
  vi.stubGlobal("Response", UpgradeResponse);
  vi.stubGlobal(
    "WebSocketPair",
    class {
      readonly 0 = new FakeSocket();
      readonly 1 = new FakeSocket();

      constructor() {
        socketPairs.push({ client: this[0], downstream: this[1] });
      }
    },
  );
};

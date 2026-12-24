import { assert, it } from "@effect/vitest";
import { deepStrictEqual } from "@effect/vitest/utils";
import { Array, ConfigProvider, Effect, Fiber, FiberSet } from "effect";
import { TestClock } from "effect/testing";
import { afterEach, beforeEach, vi } from "vite-plus/test";

import { ZeroCacheProxy } from "@/features/sync/zero-cache";

vi.mock("cloudflare:workers", () => ({ DurableObject: class {} }));

class FakeSocket extends EventTarget {
  binaryType = "blob";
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

const pairs: Array<{ readonly client: FakeSocket; readonly downstream: FakeSocket }> = [];

// Node's Response accepts neither status 101 nor a WebSocket.
class UpgradeResponse extends Response {
  constructor(
    body: null,
    {
      status = 200,
      webSocket = null,
      headers = {},
    }: Pick<ResponseInit, "status" | "headers"> & { readonly webSocket?: FakeSocket | null },
  ) {
    super(body, { headers });
    Object.defineProperties(this, { status: { value: status }, webSocket: { value: webSocket } });
  }
}

beforeEach(() => {
  pairs.length = 0;
  vi.stubGlobal("Response", UpgradeResponse);
  vi.stubGlobal(
    "WebSocketPair",
    class {
      readonly 0 = new FakeSocket();
      readonly 1 = new FakeSocket();

      constructor() {
        pairs.push({ client: this[0], downstream: this[1] });
      }
    },
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const config = ConfigProvider.fromUnknown({
  ZERO_UPSTREAM_DB: "postgres://db.test/zero",
  ZERO_ADMIN_PASSWORD: "password",
  ZERO_API_KEY: "key",
  ZERO_QUERY_URL: "https://web.test/api/sync/query",
  ZERO_MUTATE_URL: "https://web.test/api/sync/mutate",
});

const fixture = Effect.fnUntraced(function* ({
  failures,
  stopped = true,
}: {
  readonly failures: number;
  readonly stopped?: boolean;
}) {
  const fetch = vi.fn(async () => new Response(null, { status: 204 }));
  const images: globalThis.Record<string, string> = { ZeroImage: "registry.test/zero" };
  const container = {
    images,
    running: false,
    start: vi.fn((_options?: ContainerStartupOptions) => {
      if (container.running) {
        throw new Error("already running");
      }

      container.running = true;
    }),
    inspect: vi.fn(async (): Promise<Pick<ContainerInfo, "image"> | null> => ({
      image: "registry.test/zero",
    })),
    destroy: vi.fn(async () => {
      container.running = false;
    }),
    setInactivityTimeout: vi.fn(async (_durationMs: number | bigint) => {
      if (failures-- > 0) {
        container.running = !stopped;
        throw new Error("Container allocation failed");
      }
    }),
    getTcpPort: () => ({ fetch }),
  };

  const run = yield* FiberSet.makeRuntime();
  const settings = { provider: config };
  const cache = new ZeroCacheProxy((work) =>
    run(Effect.provideService(work, ConfigProvider.ConfigProvider, settings.provider)),
  );
  const connect = () =>
    cache.connect(new globalThis.Request("https://web.test/api/sync/v1/connect"), container);

  return { cache, container, connect, fetch, settings };
});

it.effect("allocation failures retry startup before forwarding the connection once", () =>
  Effect.gen(function* () {
    const { connect, container, fetch } = yield* fixture({ failures: 2 });

    const pending = yield* Effect.forkScoped(connect());
    yield* TestClock.adjust(1500);
    const response = yield* Fiber.join(pending);
    assert.strictEqual(response.status, 204);
    assert.lengthOf(container.start.mock.calls, 3);
    assert.lengthOf(fetch.mock.calls, 2);
  }),
);

it.effect("zero-cache starts with its log export settings", () =>
  Effect.gen(function* () {
    const { connect, container } = yield* fixture({ failures: 0 });

    yield* connect();
    const env = container.start.mock.calls[0]?.[0]?.env;
    assert.strictEqual(env?.ZERO_APP_ID, "zero");
  }),
);

it.effect("zero-cache starts from its own image with a full CPU", () =>
  Effect.gen(function* () {
    const { connect, container } = yield* fixture({ failures: 0 });

    yield* connect();
    const options = container.start.mock.calls[0]?.[0];
    assert.strictEqual(options?.image, "registry.test/zero");
    assert.strictEqual(options?.instance, "standard-2");
  }),
);

it.effect("a missing zero-cache image fails before startup and is not retried", () =>
  Effect.gen(function* () {
    const { connect, container } = yield* fixture({ failures: 0 });
    container.images = {};

    const failure = yield* Effect.flip(connect());
    deepStrictEqual(failure._tag, "ZeroCacheError");
    assert.isEmpty(container.start.mock.calls);
  }),
);

it.effect("a Zero upgrade restarts the running container once for all waiting tabs", () =>
  Effect.gen(function* () {
    const { connect, container } = yield* fixture({ failures: 0 });
    container.running = true;
    container.inspect.mockResolvedValue({ image: "registry.test/older-zero" });

    yield* Effect.all([connect(), connect(), connect()], { concurrency: "unbounded" });
    yield* connect();
    assert.lengthOf(container.destroy.mock.calls, 1);
    assert.lengthOf(container.start.mock.calls, 1);
    assert.strictEqual(container.start.mock.calls[0]?.[0]?.image, "registry.test/zero");
  }),
);

it.effect("a deploy without a Zero upgrade keeps the running container", () =>
  Effect.gen(function* () {
    const { connect, container } = yield* fixture({ failures: 0 });
    container.running = true;

    yield* connect();
    yield* connect();
    assert.lengthOf(container.inspect.mock.calls, 1);
    assert.isEmpty(container.destroy.mock.calls);
    assert.isEmpty(container.start.mock.calls);
  }),
);

it.effect("a container that is still starting is checked again on the next connection", () =>
  Effect.gen(function* () {
    const { connect, container } = yield* fixture({ failures: 0 });
    container.running = true;
    container.inspect.mockResolvedValueOnce({ image: "" });
    container.inspect.mockResolvedValueOnce({ image: "registry.test/older-zero" });

    yield* connect();
    assert.isEmpty(container.destroy.mock.calls);

    yield* connect();
    assert.lengthOf(container.destroy.mock.calls, 1);
    assert.lengthOf(container.start.mock.calls, 1);
  }),
);

it.effect("tabs still connect when the running image cannot be checked or stopped", () =>
  Effect.gen(function* () {
    const { connect, container } = yield* fixture({ failures: 0 });
    container.running = true;
    container.inspect.mockRejectedValueOnce(new Error("inspect"));
    container.inspect.mockResolvedValue({ image: "registry.test/older-zero" });
    container.destroy.mockRejectedValue(new Error("destroy"));

    for (const _ of ["inspection fails", "stopping fails"]) {
      const response = yield* connect();
      assert.strictEqual(response.status, 204);
    }
    assert.isEmpty(container.start.mock.calls);
  }),
);

it.effect("a connection survives a container shortage that lasts most of a minute", () =>
  Effect.gen(function* () {
    const { connect, container } = yield* fixture({ failures: Infinity });

    const pending = yield* Effect.forkScoped(connect());
    yield* TestClock.adjust("50 seconds");
    container.setInactivityTimeout.mockResolvedValue(undefined);
    yield* TestClock.adjust("5 seconds");
    const response = yield* Fiber.join(pending);
    assert.strictEqual(response.status, 204);
  }),
);

it.effect("a restarted Durable Object restores the idle timeout of a running container", () =>
  Effect.gen(function* () {
    const { cache, container } = yield* fixture({ failures: 1, stopped: false });
    container.running = true;

    cache.renewIdleTimeout(container);
    yield* TestClock.adjust(500);
    deepStrictEqual(container.setInactivityTimeout.mock.calls, [[900_000], [900_000]]);
    assert.isEmpty(container.start.mock.calls);
  }),
);

it.effect("a restarted Durable Object leaves a stopped container alone", () =>
  Effect.gen(function* () {
    const { cache, container } = yield* fixture({ failures: 0 });

    cache.renewIdleTimeout(container);
    yield* TestClock.adjust(0);
    assert.isEmpty(container.setInactivityTimeout.mock.calls);
    assert.isEmpty(container.start.mock.calls);
  }),
);

const openSocket = Effect.fnUntraced(function* ({
  connect,
  fetch,
}: Pick<Effect.Success<ReturnType<typeof fixture>>, "connect" | "fetch">) {
  const upstream = new FakeSocket();
  const upgrade = new UpgradeResponse(null, {
    status: 101,
    webSocket: upstream,
    headers: { "sec-websocket-protocol": "zero" },
  });
  // The first fetch is the readiness probe.
  if (fetch.mock.calls.length === 0) {
    fetch.mockResolvedValueOnce(new Response(null, { status: 204 }));
  }
  fetch.mockResolvedValueOnce(upgrade);

  const response = yield* connect();
  const { client, downstream } = yield* Effect.fromOption(Array.last(pairs));

  return { response, upstream, client, downstream };
});

it.effect("the container's idle timeout is renewed for as long as a tab stays connected", () =>
  Effect.gen(function* () {
    const { connect, container, fetch } = yield* fixture({ failures: 0 });
    yield* openSocket({ connect, fetch });
    yield* TestClock.adjust(0);
    const renewals = container.setInactivityTimeout.mock.calls.length;

    yield* TestClock.adjust("1 hour");
    assert.lengthOf(container.setInactivityTimeout.mock.calls, renewals + 12);
  }),
);

it.effect("renewal ends with one full idle timeout after the last tab disconnects", () =>
  Effect.gen(function* () {
    const { connect, container, fetch } = yield* fixture({ failures: 0 });
    const first = yield* openSocket({ connect, fetch });
    const second = yield* openSocket({ connect, fetch });

    first.downstream.end({ code: 1000, reason: "" });
    first.upstream.end({ code: 1000, reason: "" });
    yield* TestClock.adjust("4 minutes");
    const whileConnected = container.setInactivityTimeout.mock.calls.length;
    yield* TestClock.adjust("1 minute");
    assert.lengthOf(container.setInactivityTimeout.mock.calls, whileConnected + 1);

    second.upstream.end({ code: 1006, reason: "" });
    yield* TestClock.adjust(0);
    assert.lengthOf(container.setInactivityTimeout.mock.calls, whileConnected + 2);

    yield* TestClock.adjust("1 hour");
    assert.lengthOf(container.setInactivityTimeout.mock.calls, whileConnected + 2);
  }),
);

it.effect("a connection carries text, binary messages and close codes both ways", () =>
  Effect.gen(function* () {
    const { response, upstream, client, downstream } = yield* openSocket(
      yield* fixture({ failures: 0 }),
    );
    assert.strictEqual(response.status, 101);
    assert.strictEqual(response.headers.get("sec-websocket-protocol"), "zero");
    assert.isTrue(Object.is(response.webSocket, client));

    const chunk = new ArrayBuffer(8);
    upstream.receive(chunk);
    downstream.receive("ping");
    assert.strictEqual(upstream.binaryType, "arraybuffer");
    deepStrictEqual(downstream.send.mock.calls, [[chunk]]);
    deepStrictEqual(upstream.send.mock.calls, [["ping"]]);

    downstream.end({ code: 4000, reason: "done" });
    deepStrictEqual(upstream.close.mock.calls, [[4000, "done"]]);

    upstream.receive("late");
    assert.lengthOf(downstream.send.mock.calls, 1);
  }),
);

it.effect("a container that disappears closes the tab's connection so it can reconnect", () =>
  Effect.gen(function* () {
    const { upstream, downstream } = yield* openSocket(yield* fixture({ failures: 0 }));

    upstream.end({ code: 1006, reason: "" });
    deepStrictEqual(downstream.close.mock.calls, [[1011]]);
  }),
);

it.effect("concurrent connections share startup retries and one readiness probe", () =>
  Effect.gen(function* () {
    const { connect, container, fetch } = yield* fixture({ failures: 1 });

    const pending = yield* Effect.all([connect(), connect(), connect()], {
      concurrency: "unbounded",
    }).pipe(Effect.forkScoped);
    yield* TestClock.adjust(500);
    yield* Fiber.join(pending);
    assert.lengthOf(container.start.mock.calls, 2);
    assert.lengthOf(fetch.mock.calls, 4);
  }),
);

it.effect("a timeout configuration error on a live container does not restart it", () =>
  Effect.gen(function* () {
    const { connect, container, fetch } = yield* fixture({ failures: 1, stopped: false });

    const failure = yield* Effect.flip(connect());
    deepStrictEqual(failure._tag, "ZeroCacheError");
    assert.lengthOf(container.start.mock.calls, 1);
    assert.isEmpty(fetch.mock.calls);
  }),
);

it.effect("exhaustion releases the startup gate for the next connection", () =>
  Effect.gen(function* () {
    const { connect, container, fetch } = yield* fixture({ failures: Infinity });

    const pending = yield* connect().pipe(Effect.flip, Effect.forkScoped);
    yield* TestClock.adjust("1 minute");
    const startupFailure = yield* Fiber.join(pending);
    deepStrictEqual(startupFailure._tag, "ZeroCacheError");
    assert.isEmpty(fetch.mock.calls);

    container.setInactivityTimeout.mockResolvedValue(undefined);
    const response = yield* connect();
    assert.strictEqual(response.status, 204);
  }),
);

it.effect("interrupting the first connection leaves startup retries running without waiters", () =>
  Effect.gen(function* () {
    const { connect, container, fetch } = yield* fixture({ failures: 1 });

    const first = yield* Effect.forkScoped(connect());
    yield* TestClock.adjust(0);
    assert.lengthOf(container.start.mock.calls, 1);

    yield* Fiber.interrupt(first);
    yield* TestClock.adjust(500);
    assert.lengthOf(container.start.mock.calls, 2);

    const response = yield* connect();
    assert.strictEqual(response.status, 204);
    assert.lengthOf(fetch.mock.calls, 2);
  }),
);

it.effect("a stalled probe expires for all waiters and the next request can probe again", () =>
  Effect.gen(function* () {
    const { connect, fetch } = yield* fixture({ failures: 0 });
    fetch.mockReturnValueOnce(new Promise(() => {}));

    const pending = yield* Effect.all([Effect.flip(connect()), Effect.flip(connect())], {
      concurrency: "unbounded",
    }).pipe(Effect.forkScoped);
    yield* TestClock.adjust("1 minute");
    const errors = yield* Fiber.join(pending);
    deepStrictEqual(
      Array.map(errors, (error) => error._tag),
      ["ZeroCacheError", "ZeroCacheError"],
    );
    assert.lengthOf(fetch.mock.calls, 1);

    const response = yield* connect();
    assert.strictEqual(response.status, 204);
    assert.lengthOf(fetch.mock.calls, 3);
  }),
);

it.effect("old waiters share the replacement probe only after the new startup succeeds", () =>
  Effect.gen(function* () {
    const { connect, container, fetch } = yield* fixture({ failures: 1 });

    container.running = true;
    fetch.mockReturnValueOnce(new Promise(() => {}));

    const first = yield* Effect.forkScoped(connect());
    yield* TestClock.adjust(0);
    assert.lengthOf(fetch.mock.calls, 1);

    container.running = false;
    const second = yield* Effect.forkScoped(connect());
    yield* TestClock.adjust(499);
    assert.lengthOf(fetch.mock.calls, 1);

    yield* TestClock.adjust(1);
    yield* Fiber.joinAll([first, second]);
    assert.lengthOf(fetch.mock.calls, 4);
  }),
);

it.effect("a stalled startup expires and releases the gate", () =>
  Effect.gen(function* () {
    const { connect, container } = yield* fixture({ failures: 0 });
    container.setInactivityTimeout.mockReturnValueOnce(new Promise(() => {}));

    const pending = yield* connect().pipe(Effect.flip, Effect.forkScoped);
    yield* TestClock.adjust("1 minute");
    const startupFailure = yield* Fiber.join(pending);
    deepStrictEqual(startupFailure._tag, "ZeroCacheError");

    container.running = false;
    const response = yield* connect();
    assert.strictEqual(response.status, 204);
  }),
);

it.effect("synchronous start and port exceptions are typed failures", () =>
  Effect.gen(function* () {
    const { connect, container } = yield* fixture({ failures: 0 });
    container.start.mockImplementation(() => {
      throw new Error("start");
    });

    const pending = yield* connect().pipe(Effect.flip, Effect.forkScoped);
    yield* TestClock.adjust("1 minute");
    const startupFailure = yield* Fiber.join(pending);
    deepStrictEqual(startupFailure._tag, "ZeroCacheError");

    container.running = true;
    container.getTcpPort = () => {
      throw new Error("port");
    };

    const failure = yield* Effect.flip(connect());
    deepStrictEqual(failure._tag, "ZeroCacheError");
  }),
);

it.effect("missing configuration fails before startup and is not retried", () =>
  Effect.gen(function* () {
    const { connect, container, settings } = yield* fixture({ failures: 0 });
    settings.provider = ConfigProvider.fromUnknown({});

    const failure = yield* Effect.flip(connect());
    deepStrictEqual(failure._tag, "ConfigError");
    assert.isEmpty(container.start.mock.calls);

    settings.provider = config;
    const response = yield* connect();
    assert.strictEqual(response.status, 204);
  }),
);

import { expect, it } from "@effect/vitest";
import { ConfigProvider, Effect, Fiber, FiberSet } from "effect";
import { TestClock } from "effect/testing";
import { vi } from "vite-plus/test";

import { ZeroCacheProxy } from "@/features/sync/zero-cache";

vi.mock("cloudflare:workers", () => ({ DurableObject: class {} }));

const config = ConfigProvider.fromUnknown({
  ZERO_UPSTREAM_DB: "postgres://db.test/zero",
  ZERO_ADMIN_PASSWORD: "password",
  ZERO_API_KEY: "key",
  ZERO_QUERY_URL: "https://web.test/api/sync/query",
  ZERO_MUTATE_URL: "https://web.test/api/sync/mutate",
});

const fixture = Effect.fnUntraced(function* (failures: number, stopped = true) {
  const fetch = vi.fn(async () => new Response(null, { status: 204 }));
  const container = {
    running: false,
    start: vi.fn(() => {
      if (container.running) throw new Error("already running");
      container.running = true;
    }),
    setInactivityTimeout: vi.fn(async () => {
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
    run(work.pipe(Effect.provideService(ConfigProvider.ConfigProvider, settings.provider))),
  );
  const connect = () =>
    cache.connect(new Request("https://web.test/api/sync/v1/connect"), container);
  return { container, connect, fetch, settings };
});

it.effect("allocation failures retry startup before forwarding the connection once", () =>
  Effect.gen(function* () {
    const { connect, container, fetch } = yield* fixture(2);
    const pending = yield* connect().pipe(Effect.forkScoped);
    yield* TestClock.adjust(1500);
    expect((yield* Fiber.join(pending)).status).toBe(204);
    expect(container.start).toHaveBeenCalledTimes(3);
    expect(fetch).toHaveBeenCalledTimes(2);
  }),
);

it.effect("concurrent connections share startup retries and one readiness probe", () =>
  Effect.gen(function* () {
    const { connect, container, fetch } = yield* fixture(1);
    const pending = yield* Effect.all([connect(), connect(), connect()], {
      concurrency: "unbounded",
    }).pipe(Effect.forkScoped);
    yield* TestClock.adjust(500);
    yield* Fiber.join(pending);
    expect(container.start).toHaveBeenCalledTimes(2);
    expect(fetch).toHaveBeenCalledTimes(4);
  }),
);

it.effect("a timeout configuration error on a live container does not restart it", () =>
  Effect.gen(function* () {
    const { connect, container, fetch } = yield* fixture(1, false);
    expect((yield* Effect.flip(connect()))._tag).toBe("ZeroCacheError");
    expect(container.start).toHaveBeenCalledTimes(1);
    expect(fetch).not.toHaveBeenCalled();
  }),
);

it.effect("exhaustion releases the startup gate for the next connection", () =>
  Effect.gen(function* () {
    const { connect, container, fetch } = yield* fixture(4);
    const pending = yield* connect().pipe(Effect.flip, Effect.forkScoped);
    yield* TestClock.adjust(3500);
    expect((yield* Fiber.join(pending))._tag).toBe("ZeroCacheError");
    expect(container.start).toHaveBeenCalledTimes(4);
    expect(fetch).not.toHaveBeenCalled();
    expect((yield* connect()).status).toBe(204);
  }),
);

it.effect("interrupting the first connection leaves startup retries running without waiters", () =>
  Effect.gen(function* () {
    const { connect, container, fetch } = yield* fixture(1);
    const first = yield* Effect.forkScoped(connect());
    yield* TestClock.adjust(0);
    expect(container.start).toHaveBeenCalledTimes(1);
    yield* Fiber.interrupt(first);
    yield* TestClock.adjust(500);
    expect(container.start).toHaveBeenCalledTimes(2);
    expect((yield* connect()).status).toBe(204);
    expect(fetch).toHaveBeenCalledTimes(2);
  }),
);

it.effect("a stalled probe expires for all waiters and the next request can probe again", () =>
  Effect.gen(function* () {
    const { connect, fetch } = yield* fixture(0);
    fetch.mockReturnValueOnce(new Promise(() => {}));
    const pending = yield* Effect.all([Effect.flip(connect()), Effect.flip(connect())], {
      concurrency: "unbounded",
    }).pipe(Effect.forkScoped);
    yield* TestClock.adjust("1 minute");
    const errors = yield* Fiber.join(pending);
    expect(errors.map((error) => error._tag)).toEqual(["ZeroCacheError", "ZeroCacheError"]);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect((yield* connect()).status).toBe(204);
    expect(fetch).toHaveBeenCalledTimes(3);
  }),
);

it.effect("old waiters share the replacement probe only after the new startup succeeds", () =>
  Effect.gen(function* () {
    const { connect, container, fetch } = yield* fixture(1);
    container.running = true;
    fetch.mockReturnValueOnce(new Promise(() => {}));
    const first = yield* Effect.forkScoped(connect());
    yield* TestClock.adjust(0);
    expect(fetch).toHaveBeenCalledTimes(1);
    container.running = false;
    const second = yield* Effect.forkScoped(connect());
    yield* TestClock.adjust(499);
    expect(fetch).toHaveBeenCalledTimes(1);
    yield* TestClock.adjust(1);
    yield* Fiber.joinAll([first, second]);
    expect(fetch).toHaveBeenCalledTimes(4);
  }),
);

it.effect("a stalled startup expires and releases the gate", () =>
  Effect.gen(function* () {
    const { connect, container } = yield* fixture(0);
    container.setInactivityTimeout.mockReturnValueOnce(new Promise(() => {}));
    const pending = yield* connect().pipe(Effect.flip, Effect.forkScoped);
    yield* TestClock.adjust("1 minute");
    expect((yield* Fiber.join(pending))._tag).toBe("ZeroCacheError");
    container.running = false;
    expect((yield* connect()).status).toBe(204);
  }),
);

it.effect("synchronous start and port exceptions are typed failures", () =>
  Effect.gen(function* () {
    const { connect, container } = yield* fixture(0);
    container.start.mockImplementation(() => {
      throw new Error("start");
    });
    const pending = yield* connect().pipe(Effect.flip, Effect.forkScoped);
    yield* TestClock.adjust(3500);
    expect((yield* Fiber.join(pending))._tag).toBe("ZeroCacheError");
    container.running = true;
    container.getTcpPort = () => {
      throw new Error("port");
    };
    expect((yield* Effect.flip(connect()))._tag).toBe("ZeroCacheError");
  }),
);

it.effect("missing configuration fails before startup and is not retried", () =>
  Effect.gen(function* () {
    const { connect, container, settings } = yield* fixture(0);
    settings.provider = ConfigProvider.fromUnknown({});
    expect((yield* Effect.flip(connect()))._tag).toBe("ConfigError");
    expect(container.start).not.toHaveBeenCalled();
    settings.provider = config;
    expect((yield* connect()).status).toBe(204);
  }),
);

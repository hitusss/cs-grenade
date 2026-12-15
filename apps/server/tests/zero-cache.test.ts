import { expect, it } from "@effect/vitest";
import * as ConfigProvider from "effect/ConfigProvider";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as TestClock from "effect/testing/TestClock";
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

function fixture(failures: number, stopped = true) {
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
  const cache = new ZeroCacheProxy();
  const connect = (provider = config) =>
    cache
      .connect(new Request("https://web.test/api/sync/v1/connect"), container)
      .pipe(Effect.provideService(ConfigProvider.ConfigProvider, provider));
  return { container, connect, fetch };
}

it.effect("allocation failures retry startup before forwarding the connection once", () =>
  Effect.gen(function* () {
    const { connect, container, fetch } = fixture(2);
    const pending = yield* connect().pipe(Effect.forkScoped);
    yield* TestClock.adjust(1500);
    expect((yield* Fiber.join(pending)).status).toBe(204);
    expect(container.start).toHaveBeenCalledTimes(3);
    expect(fetch).toHaveBeenCalledTimes(2);
  }),
);

it.effect("concurrent connections share startup retries and one readiness probe", () =>
  Effect.gen(function* () {
    const { connect, container, fetch } = fixture(1);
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
    const { connect, container, fetch } = fixture(1, false);
    expect((yield* Effect.flip(connect()))._tag).toBe("ZeroCacheError");
    expect(container.start).toHaveBeenCalledTimes(1);
    expect(fetch).not.toHaveBeenCalled();
  }),
);

it.effect("exhaustion releases the startup gate for the next connection", () =>
  Effect.gen(function* () {
    const { connect, container, fetch } = fixture(4);
    const pending = yield* connect().pipe(Effect.flip, Effect.forkScoped);
    yield* TestClock.adjust(3500);
    expect((yield* Fiber.join(pending))._tag).toBe("ZeroCacheError");
    expect(container.start).toHaveBeenCalledTimes(4);
    expect(fetch).not.toHaveBeenCalled();
    expect((yield* connect()).status).toBe(204);
  }),
);

it.effect("missing configuration fails before startup and is not retried", () =>
  Effect.gen(function* () {
    const { connect, container } = fixture(0);
    expect((yield* Effect.flip(connect(ConfigProvider.fromUnknown({}))))._tag).toBe("ConfigError");
    expect(container.start).not.toHaveBeenCalled();
    expect((yield* connect()).status).toBe(204);
  }),
);

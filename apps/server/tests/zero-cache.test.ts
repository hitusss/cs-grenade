import { expect, test, vi } from "vite-plus/test";

import { ZeroCache } from "../src/features/sync/zero-cache.ts";

vi.mock("cloudflare:workers", () => ({
  DurableObject: class {
    readonly ctx: unknown;
    readonly env: unknown;
    constructor(ctx: unknown, env: unknown) {
      this.ctx = ctx;
      this.env = env;
    }
  },
}));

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
        throw new Error(
          "There is no container instance that can be provided to this Durable Object, try again later",
        );
      }
    }),
    getTcpPort: () => ({ fetch }),
  };
  const cache = Reflect.construct(ZeroCache, [{ container, waitUntil: vi.fn() }, {}]);
  const connect = () => cache.fetch(new Request("https://web.test/api/sync/v1/connect"));
  return { container, connect, fetch };
}

test("allocation failures retry startup before forwarding the connection once", async () => {
  const { connect, container, fetch } = fixture(2);
  expect((await connect()).status).toBe(204);
  expect(container.start).toHaveBeenCalledTimes(3);
  expect(fetch).toHaveBeenCalledTimes(2);
});

test("concurrent connections share startup retries and one readiness probe", async () => {
  const { connect, container, fetch } = fixture(1);
  await Promise.all([connect(), connect(), connect()]);
  expect(container.start).toHaveBeenCalledTimes(2);
  expect(fetch).toHaveBeenCalledTimes(4);
});

test("a timeout configuration error on a live container does not restart it", async () => {
  const { connect, container, fetch } = fixture(1, false);
  await expect(connect()).rejects.toMatchObject({ _tag: "ZeroCacheError" });
  expect(container.start).toHaveBeenCalledTimes(1);
  expect(fetch).not.toHaveBeenCalled();
});

test("exhaustion releases the startup gate for the next connection", async () => {
  vi.useFakeTimers();
  try {
    const { connect, container, fetch } = fixture(4);
    const failed = expect(connect()).rejects.toMatchObject({ _tag: "ZeroCacheError" });
    await vi.advanceTimersByTimeAsync(3500);
    await failed;
    expect(container.start).toHaveBeenCalledTimes(4);
    expect(fetch).not.toHaveBeenCalled();
    expect((await connect()).status).toBe(204);
  } finally {
    vi.useRealTimers();
  }
});

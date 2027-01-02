import { once } from "node:events";
import { Array, Data, Effect, Layer, Metric, pipe } from "effect";
import { FetchHttpClient, HttpClient } from "effect/http";
import { afterEach, expect, test, vi } from "vite-plus/test";

import { stopOnDisconnect, traceparentOf } from "../src/index.ts";
import { workerTelemetry } from "../src/policy.ts";
import { makeWorkerRuntime } from "../src/runtime.ts";

class MediaStoreError extends Data.TaggedError("MediaStoreError")<{
  readonly operation: string;
}> {}

const webTelemetry = workerTelemetry("web");

const serverTelemetry = workerTelemetry("server", {
  errors: { MediaStoreError: "storage" },
  expectedSlow: new globalThis.Set(["POST /api/media"]),
  messages: ["Cleaned up unused media"],
  metrics: ["media.deleted"],
});

const env = {
  AXIOM: {
    stage: "test",
    traceRatio: 1,
    logs: { name: "logs", url: "https://edge.test/v1/logs" },
    metrics: { name: "metrics", url: "https://edge.test/v1/metrics" },
    traces: { name: "traces", url: "https://edge.test/v1/traces" },
  },
  AXIOM_INGEST_TOKEN: "private-token",
};

const collect = (respond = () => Promise.resolve(new Response(null))) => {
  const pending: Promise<unknown>[] = [];
  const lifetime = { waitUntil: (promise: Promise<unknown>) => pending.push(promise) };
  const batches: { path: string; body: Buffer; headers: Headers }[] = [];

  const fetch: typeof globalThis.fetch = async (input, init) => {
    const request = new globalThis.Request(input, init);

    batches.push({
      path: new URL(request.url).pathname,
      body: Buffer.from(await request.arrayBuffer()),
      headers: request.headers,
    });

    return respond();
  };

  const runtime = makeWorkerRuntime(
    Layer.provide(FetchHttpClient.layer, Layer.succeed(FetchHttpClient.Fetch, fetch)),
  );

  return { ...runtime, lifetime, batches, flush: () => Promise.all(pending) };
};

const exportedOf = (
  batches: ReadonlyArray<{ readonly path: string; readonly body: Buffer }>,
  signal: "logs" | "traces" | "metrics",
) =>
  pipe(
    batches,
    Array.filter(({ path }) => path === `/v1/${signal}`),
    Array.map(({ body }) => body.toString("latin1")),
    Array.join(""),
  );

const serverRequest = (path = "/") => new globalThis.Request(`https://web.test${path}`);

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

test("Web rejects public trace context; internal hops, Effect functions and errors share a trace", async () => {
  const { runRequest, lifetime, batches, flush } = collect();
  const publicId = "a".repeat(32);
  const request = new globalThis.Request(
    "https://web.test/api/media/private-canary?token=private-canary",
    {
      headers: { traceparent: `00-${publicId}-0123456789abcdef-00`, cookie: "private-canary" },
    },
  );

  const fail = Effect.fn("MediaStore.get")(function* () {
    yield* Effect.annotateCurrentSpan("db.statement", "private-canary");
    yield* Effect.withSpan(Effect.void, "private-canary");
    yield* Metric.update(Metric.counter("private-canary"), 1);
    yield* Metric.update(
      Metric.counter("media.deleted", { attributes: { unit: "1", secret: "private-canary" } }),
      1,
    );
    yield* Effect.annotateLogs(Effect.logError("private-canary", new Error("private-canary")), {
      secret: "private-canary",
    });

    return yield* Effect.die(new Error("private-canary"));
  });

  const result = await runRequest(webTelemetry, {
    env,
    lifetime,
    request,
    route: "/api/*",
    handle: (web) =>
      Effect.promise(async () => {
        expect(web.traceId).not.toBe(publicId);

        const forwarded = new globalThis.Request(request.url, {
          headers: { traceparent: traceparentOf(web) },
        });
        const response = await runRequest(serverTelemetry, {
          env,
          lifetime,
          request: forwarded,
          route: "unmatched",
          handle: (server) =>
            Effect.gen(function* () {
              expect(server.traceId).toBe(web.traceId);
              yield* Effect.annotateCurrentSpan("http.route", "/api/media/:mediaId");
              yield* Effect.exit(fail());

              return new Response(null, { status: 503 });
            }),
        });

        return { status: response.status, trace: web.traceId, parent: web.spanId };
      }),
  });

  expect(result.status).toBe(503);
  await flush();
  expect(Array.map(batches, ({ path }) => path).sort()).toEqual([
    "/v1/logs",
    "/v1/metrics",
    "/v1/traces",
    "/v1/traces",
  ]);

  for (const { body, path, headers } of batches) {
    expect(body.includes("private-")).toBe(false);
    expect(headers.get("authorization")).toBe("Bearer private-token");
    expect(headers.has("traceparent")).toBe(false);

    if (path === "/v1/metrics") {
      expect(body.includes("unit")).toBe(false);
      continue;
    }

    expect(body.includes(Buffer.from(result.trace, "hex"))).toBe(true);
    if (path === "/v1/logs") {
      expect(body.includes("Worker request failed")).toBe(true);
      expect(body.includes("/api/media/:mediaId")).toBe(true);
    } else {
      expect(body.includes(Buffer.from(result.parent, "hex"))).toBe(true);
    }
  }

  expect(Array.some(batches, ({ body }) => body.includes("MediaStore.get"))).toBe(true);
});

test("a slow request is logged with what it recorded, and a known error keeps its type", async () => {
  vi.useFakeTimers({ now: 0, toFake: ["Date"] });
  const { runRequest, lifetime, batches, flush } = collect();

  try {
    await runRequest(serverTelemetry, {
      env,
      lifetime,
      request: new globalThis.Request("https://web.test/"),
      route: "unmatched",
      handle: () =>
        Effect.gen(function* () {
          yield* Effect.annotateCurrentSpan({ "error.code": "57014", secret: "private-canary" });
          yield* Effect.exit(
            Effect.withSpan(
              Effect.fail(new MediaStoreError({ operation: "private-canary" })),
              "MediaStore.get",
            ),
          );
          vi.setSystemTime(3000);

          return { status: 200 };
        }),
    });
  } finally {
    vi.useRealTimers();
  }

  await flush();

  const logs = exportedOf(batches, "logs");
  const traces = exportedOf(batches, "traces");
  expect(logs).toContain("Worker request took at least two seconds.");
  expect(logs).toContain("57014");
  expect(traces).toContain("MediaStoreError");
  expect(logs + traces).not.toContain("private-canary");
});

test("a request that is expected to take long isn't logged as slow", async () => {
  vi.useFakeTimers({ now: 0, toFake: ["Date"] });
  const { runRequest, lifetime, batches, flush } = collect();

  await runRequest(serverTelemetry, {
    env,
    lifetime,
    request: new globalThis.Request("https://web.test/api/media", { method: "POST" }),
    route: "unmatched",
    handle: () =>
      Effect.gen(function* () {
        yield* Effect.annotateCurrentSpan("http.route", "/api/media");
        vi.setSystemTime(3000);

        return { status: 200 };
      }),
  });
  vi.useRealTimers();
  await flush();

  expect(exportedOf(batches, "traces")).toContain("/api/media");
  expect(exportedOf(batches, "logs")).toBe("");
});

test("an untraced request exports nothing unless it fails", async () => {
  const { runRequest, lifetime, batches, flush } = collect();
  const poll = (status: number) =>
    runRequest(serverTelemetry, {
      env,
      lifetime,
      request: serverRequest("/api/health"),
      route: "unmatched",
      traced: false,
      handle: () => Effect.withSpan(Effect.succeed({ status }), "System.health"),
    });

  await poll(200);
  await flush();
  expect(batches).toEqual([]);

  await poll(503);
  await flush();
  expect(Array.map(batches, ({ path }) => path)).toEqual(["/v1/logs"]);
});

test("a crash exports its error name and stack frames, but not its message", async () => {
  const { runRequest, lifetime, batches, flush } = collect();
  const crash = new TypeError("private-canary\n    at private-canary (private-canary.js:1:1)");

  await expect(
    runRequest(serverTelemetry, {
      env,
      lifetime,
      request: serverRequest(),
      route: "unmatched",
      handle: () => Effect.die(crash),
    }),
  ).rejects.toThrow();
  await flush();

  for (const signal of ["logs", "traces"] as const) {
    const exported = exportedOf(batches, signal);
    expect(exported).toContain("TypeError");
    expect(exported).toMatch(/observability\.test\.ts:\d+:\d+/);
    expect(exported).not.toContain("private-canary");
  }
});

test("the Worker stays alive while it handles a request, so a disconnect can't lose its telemetry", async () => {
  const { runRequest, lifetime, batches, flush } = collect();
  const client = new AbortController();
  const waitUntil = vi.fn(lifetime.waitUntil);
  const request = new globalThis.Request("https://web.test/", { signal: client.signal });

  const response = runRequest(serverTelemetry, {
    env,
    lifetime: { waitUntil },
    request,
    route: "unmatched",
    handle: () => stopOnDisconnect(request)(Effect.never),
  });
  expect(waitUntil).toHaveBeenCalledOnce();

  client.abort();
  await expect(response).resolves.toHaveProperty("status", 499);
  await flush();

  expect(exportedOf(batches, "traces")).toContain("http.response.status_code");
  expect(exportedOf(batches, "traces")).toContain("\x18\xf3\x03");
  expect(exportedOf(batches, "logs")).toBe("");
});

test("a request with hundreds of operations keeps its own span", async () => {
  const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
  const { runRequest, lifetime, batches, flush } = collect();

  await runRequest(serverTelemetry, {
    env,
    lifetime,
    request: serverRequest(),
    route: "unmatched",
    handle: () =>
      Effect.as(
        Effect.forEach(Array.range(1, 500), () => Effect.withSpan(Effect.void, "Maps.insert")),
        { status: 200 },
      ),
  });
  await flush();

  expect(exportedOf(batches, "traces")).toContain("server.fetch");
  expect(warning).not.toHaveBeenCalled();
});

test("work that finishes in the same second exports separate metric series", async () => {
  const { runWorker, lifetime, batches, flush } = collect();

  const cleanUp = () =>
    runWorker(serverTelemetry, {
      env,
      lifetime,
      program: Metric.update(Metric.counter("media.deleted"), 1),
    });
  await Promise.all([cleanUp(), cleanUp()]);
  await flush();

  const instanceIds = pipe(
    batches,
    Array.filter(({ path }) => path === "/v1/metrics"),
    Array.map(
      ({ body }) =>
        /service\.instance\.id[^0-9a-f]*([0-9a-f-]{36})/.exec(body.toString("latin1"))?.[1],
    ),
  );

  expect(instanceIds).toEqual([expect.any(globalThis.String), expect.any(globalThis.String)]);
  expect(instanceIds[0]).not.toBe(instanceIds[1]);
});

test("without Axiom, console logs retain severity and safe fields but discard arbitrary data", async () => {
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  const { runRequest, lifetime, batches } = collect();
  const request = new globalThis.Request("https://example.test/private-canary");

  await runRequest(serverTelemetry, {
    env: {},
    lifetime,
    request,
    route: "unmatched",
    handle: () =>
      Effect.logError("private-canary", new Error("private-canary")).pipe(
        Effect.annotateLogs({ secret: "private-canary" }),
        Effect.andThen(Effect.annotateCurrentSpan("error.type", "MediaStoreError")),
        Effect.as({ status: 500 }),
      ),
  });

  expect(batches).toHaveLength(0);
  expect(error).toHaveBeenCalledWith(
    expect.objectContaining({
      message: expect.stringContaining("Worker request failed because a storage operation failed"),
      "http.response.status_code": 500,
    }),
  );
  expect(JSON.stringify(error.mock.calls)).not.toContain("private-canary");
});

test("without Axiom, a request that fails is logged with its trace ID and system code", async () => {
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  const { runRequest, lifetime } = collect();
  const refused = new Error("private-canary", { cause: { code: "ECONNREFUSED" } });
  const traceId = "4bf92f3577b34da6a3ce929d0e0e4736";

  await expect(
    runRequest(serverTelemetry, {
      env: {},
      lifetime,
      request: new globalThis.Request("https://example.test/", {
        headers: { traceparent: `00-${traceId}-00f067aa0ba902b7-01` },
      }),
      route: "unmatched",
      handle: () => Effect.die(refused),
    }),
  ).rejects.toThrow();

  expect(error).toHaveBeenCalledWith(
    expect.objectContaining({ "error.code": "ECONNREFUSED", trace_id: traceId }),
  );
  expect(JSON.stringify(error.mock.calls)).not.toContain("private-canary");
});

test("invalid exporter settings and missing credentials fall back without exporting or rerunning the work", async () => {
  const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
  const { runWorker, lifetime, batches, flush } = collect();
  const work = vi.fn(() => "done");

  for (const settings of [
    { ...env, AXIOM: { ...env.AXIOM, traceRatio: 2 } },
    { ...env, AXIOM: { ...env.AXIOM, logs: { name: "logs", url: "not a URL" } } },
    { AXIOM: env.AXIOM },
  ]) {
    expect(
      await runWorker(webTelemetry, { env: settings, lifetime, program: Effect.sync(work) }),
    ).toBe("done");
  }

  await flush();

  expect(work).toHaveBeenCalledTimes(3);
  expect(batches).toHaveLength(0);
  expect(warning).toHaveBeenCalledTimes(3);
  expect(warning).toHaveBeenLastCalledWith(expect.objectContaining({ issue: "missing_token" }));
  expect(JSON.stringify(warning.mock.calls)).not.toContain(env.AXIOM_INGEST_TOKEN);
});

test("a failed exporter layer closes through waitUntil and does not rerun the handler", async () => {
  const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
  const { runWorker } = makeWorkerRuntime(
    Layer.effect(HttpClient.HttpClient, Effect.die(new Error("private-canary"))),
  );
  const waitUntil = vi.fn<(promise: Promise<unknown>) => void>();
  const work = vi.fn(() => "done");

  expect(
    await runWorker(webTelemetry, { env, lifetime: { waitUntil }, program: Effect.sync(work) }),
  ).toBe("done");
  expect(work).toHaveBeenCalledOnce();

  await Promise.all(Array.flatten(waitUntil.mock.calls));
  expect(warning).toHaveBeenCalledWith(expect.objectContaining({ issue: "initialization" }));
  expect(JSON.stringify(warning.mock.calls)).not.toContain("private-");
});

test("a rejected handler still flushes, and unavailable ingestion cannot change the result", async () => {
  const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
  const ingestion = new EventTarget();
  const rejected = once(ingestion, "reject");
  const { runRequest, lifetime, batches, flush } = collect(async () => {
    await rejected;

    return new Response(null, { status: 403 });
  });
  const request = new globalThis.Request("https://web.test/setup?token=private-canary");
  const monitored = {
    ...env,
    CF_VERSION_METADATA: { id: "release-42" },
  };

  const successful = await runRequest(webTelemetry, {
    env: monitored,
    lifetime,
    request,
    route: "ssr",
    handle: () => Effect.succeed({ status: 200 }),
  });
  expect(successful.status).toBe(200);

  await expect(
    runRequest(webTelemetry, {
      env,
      lifetime,
      request,
      route: "ssr",
      handle: () => Effect.die(new Error("private-canary")),
    }),
  ).rejects.toThrow();

  ingestion.dispatchEvent(new Event("reject"));
  await flush();

  expect(batches).toHaveLength(3);
  for (const signal of ["traces", "logs"]) {
    expect(warning).toHaveBeenCalledWith({
      message: expect.stringContaining("Axiom export failed"),
      stage: "test",
      service: "web",
      signal,
      issue: "export_failed",
      status: 403,
    });
  }

  expect(Array.filter(batches, ({ body }) => body.includes("release-42"))).toHaveLength(1);
  expect(JSON.stringify(warning.mock.calls)).not.toContain("private-");
});

const exportDuring = async (respond: () => Promise<Response>) => {
  vi.useFakeTimers();
  const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
  const { runRequest, lifetime, batches, flush } = collect(respond);

  await runRequest(serverTelemetry, {
    env,
    lifetime,
    request: serverRequest(),
    route: "unmatched",
    handle: () => Effect.succeed({ status: 200 }),
  });
  const flushed = flush();
  await vi.advanceTimersByTimeAsync(20_000);
  await flushed;

  return { warning, batches };
};

test("an export is retried until Axiom accepts it", async () => {
  const responses = [new Response(null, { status: 503 }), new Response(null)];
  const { warning, batches } = await exportDuring(async () => responses.shift()!);

  expect(batches).toHaveLength(2);
  expect(warning).not.toHaveBeenCalled();
});

test("an Axiom outage is reported with the status it returned", async () => {
  const { warning } = await exportDuring(async () => new Response(null, { status: 503 }));

  expect(warning).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ signal: "traces", issue: "export_failed", status: 503 }),
  );
});

test("telemetry that Axiom never accepts is reported as dropped", async () => {
  const { warning } = await exportDuring(() => new Promise(() => {}));

  expect(warning).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ issue: "export_timed_out" }),
  );
});

import { Deferred, Effect, Layer, Metric } from "effect";
import { FetchHttpClient, HttpClient } from "effect/http";
import { afterEach, expect, test, vi } from "vite-plus/test";

import { makeWorkerRuntime, traceparent, workerTelemetry } from "../src/index.ts";

const webTelemetry = workerTelemetry("web");
const serverTelemetry = workerTelemetry("server", {
  operations: ["MediaStore.get", "scheduled.mediaCleanup"],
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
  const batches: Array<{ path: string; body: Buffer; headers: Headers }> = [];
  const fetch: typeof globalThis.fetch = async (input, init) => {
    const request = new Request(input, init);
    batches.push({
      path: new URL(request.url).pathname,
      body: Buffer.from(await request.arrayBuffer()),
      headers: request.headers,
    });
    return respond();
  };
  const runtime = makeWorkerRuntime(
    FetchHttpClient.layer.pipe(Layer.provide(Layer.succeed(FetchHttpClient.Fetch, fetch))),
  );
  return { ...runtime, lifetime, batches, flush: () => Promise.all(pending) };
};

afterEach(() => {
  vi.restoreAllMocks();
});

test("Web rejects public trace context; internal hops, Effect functions and errors share a trace", async () => {
  const { runRequest, lifetime, batches, flush } = collect();
  const publicId = "a".repeat(32);
  const request = new Request("https://web.test/api/media/private-canary?token=private-canary", {
    headers: { traceparent: `00-${publicId}-0123456789abcdef-00`, cookie: "private-canary" },
  });
  const fail = Effect.fn("MediaStore.get")(function* () {
    yield* Effect.annotateCurrentSpan("db.statement", "private-canary");
    yield* Effect.withSpan(Effect.void, "private-canary");
    yield* Metric.update(Metric.counter("private-canary"), 1);
    yield* Effect.logError("private-canary", new Error("private-canary")).pipe(
      Effect.annotateLogs({ secret: "private-canary" }),
    );
    return yield* Effect.die(new Error("private-canary"));
  });
  const result = await runRequest(webTelemetry, env, lifetime, request, "/api/*", (web) =>
    Effect.promise(async () => {
      expect(web.traceId).not.toBe(publicId);
      const forwarded = new Request(request.url, { headers: { traceparent: traceparent(web) } });
      const response = await runRequest(
        serverTelemetry,
        env,
        lifetime,
        forwarded,
        "unmatched",
        (server) =>
          Effect.gen(function* () {
            expect(server.traceId).toBe(web.traceId);
            yield* Effect.annotateCurrentSpan("http.route", "/api/media/:mediaId");
            yield* Effect.exit(fail());
            return new Response(null, { status: 503 });
          }),
      );
      return { status: response.status, trace: web.traceId, parent: web.spanId };
    }),
  );
  expect(result.status).toBe(503);
  await flush();
  expect(batches).toHaveLength(5);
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
  expect(batches.some(({ body }) => body.includes("MediaStore.get"))).toBe(true);
});

test("without Axiom, console logs retain severity and safe fields but discard arbitrary data", async () => {
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  const { runRequest, lifetime, batches } = collect();
  const request = new Request("https://example.test/private-canary");
  await runRequest(serverTelemetry, {}, lifetime, request, "unmatched", () =>
    Effect.logError("private-canary", new Error("private-canary")).pipe(
      Effect.annotateLogs({ secret: "private-canary" }),
      Effect.as({ status: 500 }),
    ),
  );
  expect(batches).toHaveLength(0);
  expect(error).toHaveBeenCalledWith(
    expect.objectContaining({ message: "Worker request failed", "http.response.status_code": 500 }),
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
    expect(await runWorker(webTelemetry, settings, lifetime, Effect.sync(work))).toBe("done");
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
  expect(await runWorker(webTelemetry, env, { waitUntil }, Effect.sync(work))).toBe("done");
  expect(work).toHaveBeenCalledTimes(1);
  expect(waitUntil).toHaveBeenCalledTimes(1);
  await waitUntil.mock.calls[0]?.[0];
  expect(warning).toHaveBeenCalledWith(expect.objectContaining({ issue: "initialization" }));
  expect(JSON.stringify(warning.mock.calls)).not.toContain("private-");
});

test("unsampled concurrent requests keep independent metrics and retain errors", async () => {
  const { runRequest, lifetime, batches, flush } = collect();
  const unsampled = { ...env, AXIOM: { ...env.AXIOM, traceRatio: 0 } };
  const request = new Request("https://example.test/secret", {
    headers: { traceparent: "malformed" },
  });
  await Promise.all(
    [200, 500].map((status) =>
      runRequest(serverTelemetry, unsampled, lifetime, request, "unmatched", () =>
        Effect.succeed({ status }),
      ),
    ),
  );
  await flush();
  expect(batches.map(({ path }) => path).sort()).toEqual([
    "/v1/logs",
    "/v1/metrics",
    "/v1/metrics",
  ]);
  const metrics = batches.filter(({ path }) => path === "/v1/metrics");
  for (const status of ["200", "500"]) {
    expect(metrics.filter(({ body }) => body.includes(status))).toHaveLength(1);
  }
});

test("a rejected handler still flushes, and unavailable ingestion cannot change the result", async () => {
  const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
  const response = Deferred.makeUnsafe<Response>();
  const { runRequest, lifetime, batches, flush } = collect(() =>
    Effect.runPromise(Deferred.await(response)),
  );
  const request = new Request("https://web.test/setup?token=private-canary");
  const monitored = {
    ...env,
    CF_VERSION_METADATA: { id: "release-42" },
  };
  const successful = await runRequest(webTelemetry, monitored, lifetime, request, "ssr", () =>
    Effect.succeed({ status: 200 }),
  );
  expect(successful.status).toBe(200);
  await expect(
    runRequest(webTelemetry, env, lifetime, request, "ssr", () =>
      Effect.die(new Error("private-canary")),
    ),
  ).rejects.toThrow();
  await Effect.runPromise(Deferred.succeed(response, new Response(null, { status: 403 })));
  await flush();
  expect(batches).toHaveLength(5);
  for (const signal of ["metrics", "traces", "logs"]) {
    expect(warning).toHaveBeenCalledWith({
      message: "Axiom export issue",
      stage: "test",
      service: "web",
      signal,
      issue: "export_failed",
    });
  }
  expect(batches.filter(({ body }) => body.includes("release-42"))).toHaveLength(2);
  expect(JSON.stringify(warning.mock.calls)).not.toContain("private-");
});

test("scheduled work flushes its metrics, logs and spans, and local work never exports", async () => {
  const { runWorker, lifetime, batches, flush } = collect();
  await runWorker(serverTelemetry, {}, lifetime, Effect.void);
  expect(batches).toHaveLength(0);
  const cleanup = Effect.gen(function* () {
    yield* Metric.update(Metric.counter("media.deleted"), 2);
    yield* Effect.logInfo("Cleaned up unused media");
  }).pipe(Effect.withSpan("scheduled.mediaCleanup"));
  await runWorker(serverTelemetry, env, lifetime, cleanup);
  await flush();
  expect(batches).toHaveLength(3);
  expect(batches.some(({ body }) => body.includes("media.deleted"))).toBe(true);
});

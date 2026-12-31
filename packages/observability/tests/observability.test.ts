import { once } from "node:events";
import { Array, Data, Effect, Layer, Metric, pipe } from "effect";
import { FetchHttpClient, HttpClient } from "effect/http";
import { afterEach, expect, test, vi } from "vite-plus/test";

import { makeWorkerRuntime, traceparentOf, workerTelemetry } from "../src/index.ts";

class MediaStoreError extends Data.TaggedError("MediaStoreError")<{
  readonly operation: string;
}> {}

const webTelemetry = workerTelemetry("web");

const serverTelemetry = workerTelemetry("server", {
  errors: { MediaStoreError: "storage" },
  operations: ["MediaStore.get", "Media.scheduledCleanup"],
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

afterEach(() => {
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

  expect(Array.some(batches, ({ body }) => body.includes("MediaStore.get"))).toBe(true);
});

test("a slow request is logged with what it recorded, and a known error keeps its type", async () => {
  vi.useFakeTimers({ now: 0 });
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

  const bodyOf = (signal: string) =>
    pipe(
      batches,
      Array.filter(({ path }) => path === `/v1/${signal}`),
      Array.map(({ body }) => body.toString("latin1")),
      Array.join(""),
    );
  expect(bodyOf("logs")).toContain("57014");
  expect(bodyOf("traces")).toContain("MediaStoreError");
  expect(bodyOf("logs") + bodyOf("traces")).not.toContain("private-canary");
});

test("requests that finish in the same second export separate metric series", async () => {
  const { runRequest, lifetime, batches, flush } = collect();
  const request = new globalThis.Request("https://web.test/setup");

  const visit = () =>
    runRequest(webTelemetry, {
      env,
      lifetime,
      request,
      route: "ssr",
      handle: () => Effect.succeed({ status: 200 }),
    });
  await Promise.all([visit(), visit()]);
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

test("a request that fails is logged with the system code behind the failure", async () => {
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  const { runRequest, lifetime } = collect();
  const refused = new Error("private-canary", { cause: { code: "ECONNREFUSED" } });

  await expect(
    runRequest(serverTelemetry, {
      env: {},
      lifetime,
      request: new globalThis.Request("https://example.test/"),
      route: "unmatched",
      handle: () => Effect.die(refused),
    }),
  ).rejects.toThrow();

  expect(error).toHaveBeenCalledWith(expect.objectContaining({ "error.code": "ECONNREFUSED" }));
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
  expect(work).toHaveBeenCalledTimes(1);
  expect(waitUntil).toHaveBeenCalledTimes(1);

  await waitUntil.mock.calls[0]?.[0];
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

  expect(batches).toHaveLength(5);
  for (const signal of ["metrics", "traces", "logs"]) {
    expect(warning).toHaveBeenCalledWith({
      message: expect.stringContaining("Axiom export failed"),
      stage: "test",
      service: "web",
      signal,
      issue: "export_failed",
    });
  }

  expect(Array.filter(batches, ({ body }) => body.includes("release-42"))).toHaveLength(2);
  expect(JSON.stringify(warning.mock.calls)).not.toContain("private-");
});

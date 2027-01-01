import { assert, it } from "@effect/vitest";
import { deepStrictEqual } from "@effect/vitest/utils";
import {
  Array,
  ConfigProvider,
  Deferred,
  Effect,
  Fiber,
  FiberSet,
  Logger,
  Metric,
  Option,
  pipe,
  Record,
  References,
} from "effect";
import { TestClock } from "effect/testing";
import { afterEach, beforeEach, vi } from "vite-plus/test";

import { UserId } from "@cs-grenade/contracts/auth";

import { setConnectingUser } from "@/features/sync/connecting-user";
import { ZeroCacheProxy } from "@/features/sync/zero-cache-proxy";
import { FakeSocket, socketPairs, stubWebSockets, UpgradeResponse } from "./fake-web-sockets.ts";
import { withRecordedSpans } from "./recorded-spans.ts";
import { zeroErrorOf } from "./zero-error.ts";

beforeEach(stubWebSockets);

afterEach(() => {
  vi.unstubAllGlobals();
});

const settings = {
  ZERO_UPSTREAM_DB: "postgres://db.test/zero",
  ZERO_ADMIN_PASSWORD: "password",
  ZERO_API_KEY: "key",
  ZERO_QUERY_URL: "https://web.test/api/sync/query",
  ZERO_MUTATE_URL: "https://web.test/api/sync/mutate",
};

const axiom = {
  AXIOM: {
    stage: "prod",
    traceRatio: 0.1,
    logs: { name: "app-logs", url: "https://axiom.test/v1/logs" },
    traces: { name: "app-traces", url: "https://axiom.test/v1/traces" },
    metrics: { name: "app-metrics", url: "https://axiom.test/v1/metrics" },
  },
  AXIOM_INGEST_TOKEN: "ingest-only",
};

const deployment = { CF_VERSION_METADATA: { id: "deployment-1" } };

const deployedImage = "registry.test/zero";

const fixture = Effect.fnUntraced(function* ({
  failures,
  stopped = true,
  telemetry = {},
}: {
  readonly failures: number;
  readonly stopped?: boolean;
  readonly telemetry?: object;
}) {
  const fetch = vi.fn(async () => new Response(null, { status: 204 }));
  const images: globalThis.Record<string, string> = { ZeroImage: deployedImage };
  let started: ContainerInfo = { image: deployedImage, labels: {} };
  const container = {
    images,
    running: false,
    start: vi.fn((options?: ContainerStartupOptions) => {
      if (container.running) {
        throw new Error("already running");
      }

      container.running = true;
      started = { image: options?.image ?? "", labels: options?.labels ?? {} };
    }),
    inspect: vi.fn(async (): Promise<ContainerInfo | null> => started),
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
  const deploy = (changedSettings: Partial<typeof settings & typeof deployment> = {}) => {
    const config = ConfigProvider.fromUnknown({ ...settings, ...telemetry, ...changedSettings });
    const cache = new ZeroCacheProxy((work) =>
      run(Effect.provideService(work, ConfigProvider.ConfigProvider, config)),
    );
    const connect = (userId = "user-1") => {
      const request = new globalThis.Request("https://web.test/api/sync/v1/connect");
      setConnectingUser(request.headers, UserId.make(userId));

      return cache.connect(request, Option.some(container));
    };

    return { cache, connect };
  };

  return { ...deploy(), deploy, container, fetch };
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

const startedEnv = Effect.fnUntraced(function* (telemetry: object) {
  const { connect, container } = yield* fixture({ failures: 0, telemetry });
  yield* connect();

  return container.start.mock.calls[0]?.[0]?.env ?? {};
});

const exporterSettings = (env: globalThis.Record<string, string>) =>
  Record.filter(env, (_, key) => key.startsWith("OTEL_"));

it.effect("zero-cache exports only its metrics to the stage's Axiom dataset", () =>
  Effect.gen(function* () {
    const env = yield* startedEnv(axiom);

    assert.deepStrictEqual(exporterSettings(env), {
      OTEL_SERVICE_NAME: "zero-cache-container",
      OTEL_RESOURCE_ATTRIBUTES: "deployment.environment.name=prod,cloud.provider=cloudflare",
      OTEL_NODE_RESOURCE_DETECTORS: "env",
      OTEL_LOGS_EXPORTER: "none",
      OTEL_TRACES_EXPORTER: "none",
      OTEL_METRICS_EXPORTER: "otlp",
      OTEL_EXPORTER_OTLP_METRICS_ENDPOINT: "https://axiom.test/v1/metrics",
      OTEL_EXPORTER_OTLP_METRICS_PROTOCOL: "http/protobuf",
      OTEL_EXPORTER_OTLP_METRICS_HEADERS:
        "authorization=Bearer%20ingest-only,x-axiom-metrics-dataset=app-metrics",
      OTEL_EXPORTER_OTLP_METRICS_TEMPORALITY_PREFERENCE: "delta",
      OTEL_METRIC_EXPORT_INTERVAL: "60000",
    });
  }),
);

it.effect("zero-cache starts without exporting when Axiom settings are missing or invalid", () =>
  Effect.gen(function* () {
    for (const telemetry of [
      {},
      { AXIOM: axiom.AXIOM },
      { ...axiom, AXIOM_INGEST_TOKEN: "" },
      { ...axiom, AXIOM: { ...axiom.AXIOM, traceRatio: 2 } },
    ]) {
      const env = yield* startedEnv(telemetry);
      assert.strictEqual(env["ZERO_APP_ID"], "zero");
      assert.isEmpty(exporterSettings(env));
    }
  }),
);

it.effect("a Zero upgrade restarts the running container once for all waiting tabs", () =>
  Effect.gen(function* () {
    const { connect, container, deploy } = yield* fixture({ failures: 0 });
    yield* connect();

    const upgradedImage = "registry.test/newer-zero";
    container.images["ZeroImage"] = upgradedImage;
    const redeployed = deploy();
    yield* Effect.all([redeployed.connect(), redeployed.connect(), redeployed.connect()], {
      concurrency: "unbounded",
    });
    yield* redeployed.connect();
    assert.lengthOf(container.destroy.mock.calls, 1);
    assert.lengthOf(container.start.mock.calls, 2);
    assert.strictEqual(container.start.mock.calls[1]?.[0]?.image, upgradedImage);
  }),
);

it.effect("a deploy that changes neither the image nor the settings keeps the container", () =>
  Effect.gen(function* () {
    const { connect, container, deploy } = yield* fixture({ failures: 0 });
    yield* connect();

    const redeployed = deploy();
    yield* redeployed.connect();
    yield* redeployed.connect();
    assert.lengthOf(container.inspect.mock.calls, 1);
    assert.isEmpty(container.destroy.mock.calls);
    assert.lengthOf(container.start.mock.calls, 1);
  }),
);

it.effect(
  "zero-cache's metrics name the deployment that started it, and the next one keeps it",
  () =>
    Effect.gen(function* () {
      const { connect, container, deploy } = yield* fixture({ failures: 0, telemetry: deployment });
      yield* connect();
      const env = container.start.mock.calls[0]?.[0]?.env;
      assert.strictEqual(env?.["ZERO_SERVER_VERSION"], "deployment-1");

      const redeployed = deploy({ CF_VERSION_METADATA: { id: "deployment-2" } });
      yield* redeployed.connect();
      assert.isEmpty(container.destroy.mock.calls);
    }),
);

it.effect("a changed admin password restarts the running container once for all waiting tabs", () =>
  Effect.gen(function* () {
    const { connect, container, deploy } = yield* fixture({ failures: 0 });
    yield* connect();

    const redeployed = deploy({ ZERO_ADMIN_PASSWORD: "rotated" });
    yield* Effect.all([redeployed.connect(), redeployed.connect()], { concurrency: "unbounded" });
    yield* redeployed.connect();
    assert.lengthOf(container.destroy.mock.calls, 1);
    assert.lengthOf(container.start.mock.calls, 2);
    assert.strictEqual(container.start.mock.calls[1]?.[0]?.env?.["ZERO_ADMIN_PASSWORD"], "rotated");
  }),
);

it.effect("a running container with unknown settings is restarted", () =>
  Effect.gen(function* () {
    const { connect, container } = yield* fixture({ failures: 0 });
    container.running = true;

    yield* connect();
    assert.lengthOf(container.destroy.mock.calls, 1);
    assert.lengthOf(container.start.mock.calls, 1);
  }),
);

it.effect("the labels on a container reveal none of its settings", () =>
  Effect.gen(function* () {
    const { connect, container } = yield* fixture({ failures: 0 });
    yield* connect();

    const labels = container.start.mock.calls[0]?.[0]?.labels ?? {};
    assert.match(labels["settings"] ?? "", /^[0-9a-f]{64}$/);
  }),
);

it.effect("tabs still reach a running container when the deployed settings are invalid", () =>
  Effect.gen(function* () {
    const { connect, container, deploy } = yield* fixture({ failures: 0 });
    yield* connect();

    const response = yield* deploy({ ZERO_QUERY_URL: "not a URL" }).connect();
    assert.strictEqual(response.status, 204);
    assert.isEmpty(container.destroy.mock.calls);
  }),
);

it.effect("a container that is still starting is checked again on the next connection", () =>
  Effect.gen(function* () {
    const { connect, container } = yield* fixture({ failures: 0 });
    container.running = true;
    container.inspect.mockResolvedValueOnce({ image: "", labels: {} });
    container.inspect.mockResolvedValueOnce({ image: "registry.test/older-zero", labels: {} });

    yield* connect();
    assert.isEmpty(container.destroy.mock.calls);

    yield* connect();
    assert.lengthOf(container.destroy.mock.calls, 1);
    assert.lengthOf(container.start.mock.calls, 1);
  }),
);

it.effect("tabs still connect when the running image cannot be checked or stopped", () => {
  const reported: globalThis.Array<unknown> = [];
  const logs = Logger.layer([
    Logger.make(({ fiber, logLevel }) => {
      if (logLevel === "Warn") {
        reported.push(fiber.getRef(References.CurrentLogAnnotations)["error.type"]);
      }
    }),
  ]);

  return Effect.gen(function* () {
    const { connect, container } = yield* fixture({ failures: 0 });
    container.running = true;
    container.inspect.mockRejectedValueOnce(new Error("inspect"));
    container.inspect.mockResolvedValue({ image: "registry.test/older-zero", labels: {} });
    container.destroy.mockRejectedValue(new Error("destroy"));

    for (const _ of ["inspection fails", "stopping fails"]) {
      const response = yield* connect();
      assert.strictEqual(response.status, 204);
    }
    assert.isEmpty(container.start.mock.calls);
    assert.deepEqual(reported, ["InspectionFailed", "StopFailed"]);
  }).pipe(Effect.provide(logs));
});

it.effect("a restarted Durable Object restores the idle timeout of a running container", () =>
  Effect.gen(function* () {
    const { cache, container } = yield* fixture({ failures: 1, stopped: false });
    container.running = true;

    cache.renewIdleTimeout(container);
    yield* TestClock.adjust(500);
    assert.deepStrictEqual(container.setInactivityTimeout.mock.calls, [[900_000], [900_000]]);
    assert.isEmpty(container.start.mock.calls);
  }),
);

const openSocket = Effect.fnUntraced(function* ({
  connect,
  fetch,
  userId,
}: Pick<Effect.Success<ReturnType<typeof fixture>>, "connect" | "fetch"> & {
  readonly userId?: string;
}) {
  const upstream = new FakeSocket();
  const upgrade = new UpgradeResponse(null, {
    status: 101,
    webSocket: upstream,
    headers: { "sec-websocket-protocol": "zero" },
  });
  const awaitsReadinessProbe = Array.isArrayEmpty(fetch.mock.calls);
  if (awaitsReadinessProbe) {
    fetch.mockResolvedValueOnce(new Response(null, { status: 204 }));
  }
  fetch.mockResolvedValueOnce(upgrade);

  const response = yield* connect(userId);
  const { client, downstream } = yield* Effect.fromOption(Array.last(socketPairs));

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
    const connection = yield* fixture({ failures: 0 });
    const { response, upstream, client, downstream } = yield* openSocket(connection);
    assert.strictEqual(response.status, 101);
    assert.strictEqual(response.headers.get("sec-websocket-protocol"), "zero");
    assert.isTrue(Object.is(response.webSocket, client));

    const chunk = new ArrayBuffer(8);
    upstream.receive(chunk);
    downstream.receive("ping");
    assert.strictEqual(upstream.binaryType, "arraybuffer");
    assert.deepStrictEqual(downstream.send.mock.calls, [[chunk]]);
    assert.deepStrictEqual(upstream.send.mock.calls, [["ping"]]);

    downstream.end({ code: 4000, reason: "done" });
    assert.deepStrictEqual(upstream.close.mock.calls, [[4000, "done"]]);

    upstream.receive("late");
    assert.lengthOf(downstream.send.mock.calls, 1);
  }),
);

it.effect("a container that disappears closes the tab's connection so it can reconnect", () =>
  Effect.gen(function* () {
    const connection = yield* fixture({ failures: 0 });
    const { upstream, downstream } = yield* openSocket(connection);

    upstream.end({ code: 1006, reason: "" });
    assert.deepStrictEqual(downstream.close.mock.calls, [[1011]]);
  }),
);

const connectionLimit = 30;
const queueLimit = 32 * 1024 * 1024;

const refusalOf = ({ downstream }: { readonly downstream: FakeSocket }) =>
  pipe(
    Array.head(downstream.send.mock.calls),
    Option.map(([sent]) => zeroErrorOf(sent)[1].kind),
  );

it.effect("a signed-in person with too many tabs is refused until one of them closes", () =>
  Effect.gen(function* () {
    const { connect, fetch } = yield* fixture({ failures: 0 });
    const tabs = yield* Effect.forEach(Array.range(1, connectionLimit), () =>
      openSocket({ connect, fetch }),
    );
    const forwarded = fetch.mock.calls.length;

    yield* connect();
    const refused = yield* Effect.fromOption(Array.last(socketPairs));
    assert.deepStrictEqual(refusalOf(refused), Option.some("ServerOverloaded"));
    const snapshots = yield* Metric.snapshot;
    const refusals = Array.findFirst(snapshots, ({ id }) => id === "sync.connection.refusals");
    const { attributes } = yield* Effect.fromOption(refusals);
    assert.deepStrictEqual(attributes, { "sync.refusal.reason": "too_many_connections" });
    assert.strictEqual(refused.downstream.close.mock.calls[0]?.[0], 1013);
    assert.lengthOf(fetch.mock.calls, forwarded);

    yield* connect("user-2");
    assert.lengthOf(fetch.mock.calls, forwarded + 1);

    tabs[0]?.upstream.end({ code: 1000, reason: "" });
    yield* connect();
    assert.lengthOf(fetch.mock.calls, forwarded + 2);
  }),
);

it.effect("connections count as cold starts until zero-cache answers", () =>
  Effect.gen(function* () {
    const { cache, connect, container, fetch } = yield* fixture({ failures: 0 });
    const answer = yield* Deferred.make<Response>();
    const context = yield* Effect.context();
    fetch.mockImplementationOnce(() => Effect.runPromiseWith(context)(Deferred.await(answer)));
    const beforeStart = yield* cache.isColdStart(container);
    assert.isTrue(beforeStart);

    const pending = yield* Effect.forkScoped(connect());
    yield* TestClock.adjust(0);
    assert.isTrue(container.running);
    const whileStarting = yield* cache.isColdStart(container);
    assert.isTrue(whileStarting);

    yield* Deferred.succeed(answer, new Response(null, { status: 204 }));
    yield* Fiber.join(pending);
    const onceReady = yield* cache.isColdStart(container);
    assert.isFalse(onceReady);
  }),
);

it.effect("connections that never open don't count towards the limit", () =>
  Effect.gen(function* () {
    const { connect, fetch } = yield* fixture({ failures: 0 });
    yield* connect();
    fetch.mockRejectedValueOnce(new Error("connection refused"));
    yield* Effect.flip(connect());

    for (const _ of Array.range(1, connectionLimit)) {
      const response = yield* connect();
      assert.strictEqual(response.status, 204);
    }
  }),
);

it.effect("a tab is disconnected when its person has too much data waiting for zero-cache", () =>
  Effect.gen(function* () {
    const { connect, fetch } = yield* fixture({ failures: 0 });
    const first = yield* openSocket({ connect, fetch });
    const second = yield* openSocket({ connect, fetch });
    const other = yield* openSocket({ connect, fetch, userId: "user-2" });

    first.upstream.bufferedAmount = queueLimit;
    second.downstream.receive("fits");
    assert.isEmpty(second.downstream.close.mock.calls);

    second.upstream.bufferedAmount = 1;
    second.downstream.receive("too much");
    other.downstream.receive("unaffected");
    const closed = [[1008, "Sync stopped because too much data is waiting. Reload CS-Grenade."]];
    assert.deepStrictEqual(second.downstream.close.mock.calls, closed);
    assert.deepStrictEqual(second.upstream.close.mock.calls, closed);
    assert.isEmpty(other.downstream.close.mock.calls);
  }),
);

it.effect("a closed tab counts until zero-cache has taken its waiting data", () =>
  Effect.gen(function* () {
    const { connect, fetch } = yield* fixture({ failures: 0 });
    const closed = yield* openSocket({ connect, fetch });
    closed.upstream.bufferedAmount = queueLimit + 1;
    closed.downstream.end({ code: 1000, reason: "" });

    const early = yield* openSocket({ connect, fetch });
    early.downstream.receive("ping");
    assert.lengthOf(early.downstream.close.mock.calls, 1);

    closed.upstream.end({ code: 1000, reason: "" });
    const later = yield* openSocket({ connect, fetch });
    later.downstream.receive("ping");
    assert.isEmpty(later.downstream.close.mock.calls);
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

it.effect("starting zero-cache shows in the trace of the connection that needed it", () =>
  withRecordedSpans((spans) =>
    Effect.gen(function* () {
      const { connect } = yield* fixture({ failures: 0 });
      const traceId = yield* Effect.gen(function* () {
        const { traceId } = yield* Effect.currentSpan;
        yield* connect();

        return traceId;
      }).pipe(Effect.withSpan("connection", { root: true }));

      for (const name of ["ZeroCache.startContainer", "ZeroCache.probe"]) {
        const span = yield* Effect.fromOption(Array.findFirst(spans, (span) => span.name === name));
        assert.strictEqual(span.traceId, traceId);
      }
    }),
  ),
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

/// <reference types="@cloudflare/workers-types" />

import { DurableObject } from "cloudflare:workers";
import {
  Config,
  ConfigProvider,
  Deferred,
  Effect,
  Metric,
  Redacted,
  Schedule,
  Schema,
  Struct,
} from "effect";

import {
  runRequest,
  runWorker,
  workerTelemetry,
  type TelemetryBindings,
} from "@cs-grenade/observability";

import { fields, zeroFields, zeroMetrics } from "@/telemetry-names";
import { Readiness, waitSpan, type RunShared } from "./readiness.ts";

const zeroPort = 4848;
const idleTimeoutMs = 15 * 60_000;
const authRecheckSeconds = 30;

export class ZeroCacheError extends Schema.TaggedError<
  ZeroCacheError,
  { readonly brand: unique symbol }
>()("ZeroCacheError", {
  message: Schema.String,
  cause: Schema.optional(Schema.Defect()),
}) {}

const containerSettings = Schema.Struct({
  ZERO_UPSTREAM_DB: Schema.Redacted(Schema.String),
  ZERO_ADMIN_PASSWORD: Schema.Redacted(Schema.String),
  ZERO_API_KEY: Schema.Redacted(Schema.String),
  ZERO_QUERY_URL: Schema.URLFromString,
  ZERO_MUTATE_URL: Schema.URLFromString,
});
const containerKeys = Struct.keys(containerSettings.fields);
const containerConfig = Config.schema(containerSettings);
export interface ZeroCacheBindings
  extends TelemetryBindings, Record<(typeof containerKeys)[number], string> {}

const starts = Metric.counter(zeroMetrics.starts, { incremental: true });
const starting = "Starting zero-cache";
const allocationFailed = "Zero-cache stopped during startup";
const proxy = "ZeroCache.proxy";
const ensureRunning = "ZeroCache.ensureRunning";
const startContainer = "ZeroCache.startContainer";
const probe = "ZeroCache.probe";
const telemetry = workerTelemetry("zero-cache", {
  operations: [proxy, waitSpan, ensureRunning, startContainer, probe],
  messages: [starting, allocationFailed],
  fields: [...Object.values(zeroFields), fields.outcome],
  metrics: Object.values(zeroMetrics),
  errors: { [ZeroCacheError.identifier]: "sync", ConfigError: "configuration" },
});

export class ZeroCache extends DurableObject<ZeroCacheBindings> {
  private readonly connections = new ZeroCacheProxy((work) => {
    const provider = ConfigProvider.fromUnknown(Struct.pick(this.env, containerKeys));
    this.ctx.waitUntil(
      runWorker(
        telemetry,
        this.env,
        this.ctx,
        work.pipe(Effect.provideService(ConfigProvider.ConfigProvider, provider)),
      ),
    );
  });

  override fetch(request: Request): Promise<Response> {
    return runRequest(telemetry, this.env, this.ctx, request, "/api/sync/:version/connect", () =>
      this.connections.connect(request, this.ctx.container),
    );
  }
}

interface CacheContainer extends Pick<Container, "running" | "start" | "setInactivityTimeout"> {
  getTcpPort(port: number): Pick<Fetcher, "fetch">;
}

type StartupError = ZeroCacheError | Config.ConfigError;

const isRunning = (container: CacheContainer) =>
  Effect.try({
    try: () => container.running,
    catch: (cause) => new ZeroCacheError({ message: "Could not inspect zero-cache", cause }),
  });

const getPort = (container: CacheContainer) =>
  Effect.try({
    try: () => container.getTcpPort(zeroPort),
    catch: (cause) => new ZeroCacheError({ message: "Could not open the zero-cache port", cause }),
  });

const deadline = Effect.timeoutOrElse({
  duration: "1 minute",
  orElse: () => Effect.fail(new ZeroCacheError({ message: "Timed out waiting for zero-cache" })),
});

export class ZeroCacheProxy {
  private readonly readiness: Readiness<StartupError>;
  private startup: Deferred.Deferred<void, StartupError> | undefined;

  private readonly runShared: RunShared;

  constructor(runShared: RunShared) {
    this.runShared = runShared;
    this.readiness = new Readiness(runShared);
  }

  readonly connect = Effect.fn(proxy)(
    { self: this },
    function* (request: Request, container: CacheContainer | undefined) {
      if (container === undefined) {
        return yield* new ZeroCacheError({
          message: "ZeroCache has no container attached",
        });
      }
      yield* this.ensureRunning(container);
      yield* this.readiness.wait(
        Effect.suspend(() => (this.startup ? Deferred.await(this.startup) : Effect.void)).pipe(
          Effect.andThen(waitUntilListening(container)),
          deadline,
        ),
      );
      const port = yield* getPort(container);
      return yield* Effect.tryPromise({
        try: () => port.fetch(request.url.replace(/^https:/, "http:"), request),
        catch: (cause) => new ZeroCacheError({ message: "Could not reach zero-cache", cause }),
      });
    },
  );

  private readonly ensureRunning = Effect.fn(ensureRunning)(
    { self: this },
    function* (container: CacheContainer) {
      const running = yield* isRunning(container);
      yield* Effect.annotateCurrentSpan(zeroFields.coldStart, !running);
      if (this.startup) return yield* Deferred.await(this.startup);
      if (running) return;
      const pending = Deferred.makeUnsafe<void, StartupError>();
      this.startup = pending;
      this.readiness.reset();
      this.runShared(
        this.startContainer(container).pipe(
          Effect.retry({
            schedule: Schedule.exponential("500 millis"),
            times: 3,
            while: (error) =>
              error._tag === "ZeroCacheError"
                ? isRunning(container).pipe(Effect.map((live) => !live))
                : Effect.succeed(false),
          }),
          deadline,
          Effect.ensuring(
            Effect.sync(() => {
              this.startup = undefined;
            }),
          ),
          Deferred.into(pending),
          Effect.asVoid,
        ),
      );
      return yield* Deferred.await(pending);
    },
  );

  private readonly startContainer = Effect.fn(startContainer)(
    { self: this },
    function* (container: CacheContainer) {
      if (yield* isRunning(container)) return;
      const config = yield* containerConfig;
      yield* Effect.logInfo(starting);
      yield* Effect.try({
        try: () =>
          container.start({
            enableInternet: true,
            env: {
              ZERO_UPSTREAM_DB: Redacted.value(config.ZERO_UPSTREAM_DB),
              ZERO_ADMIN_PASSWORD: Redacted.value(config.ZERO_ADMIN_PASSWORD),
              ZERO_QUERY_URL: config.ZERO_QUERY_URL.href,
              ZERO_MUTATE_URL: config.ZERO_MUTATE_URL.href,
              ZERO_QUERY_API_KEY: Redacted.value(config.ZERO_API_KEY),
              ZERO_MUTATE_API_KEY: Redacted.value(config.ZERO_API_KEY),
              ZERO_QUERY_FORWARD_COOKIES: "true",
              ZERO_MUTATE_FORWARD_COOKIES: "true",
              ZERO_AUTH_REQUIRE_SERVER_USER_ID: "true",
              ZERO_AUTH_RETRANSFORM_INTERVAL_SECONDS: String(authRecheckSeconds),
              ZERO_AUTH_REVALIDATE_INTERVAL_SECONDS: String(authRecheckSeconds),
              ZERO_ALLOW_LEGACY_QUERIES: "false",
              ZERO_ENABLE_CRUD_MUTATIONS: "false",
              ZERO_APP_ID: "zero",
              ZERO_APP_PUBLICATIONS: "cs_grenade_zero",
              // The container disk is ephemeral; the replica is rebuilt on start.
              ZERO_REPLICA_FILE: "/tmp/zero.db",
              ZERO_NUM_SYNC_WORKERS: "1",
            },
          }),
        catch: (cause) => new ZeroCacheError({ message: "Could not start zero-cache", cause }),
      });
      yield* Metric.update(starts, 1);
      yield* Effect.tryPromise({
        try: () => container.setInactivityTimeout(idleTimeoutMs),
        catch: (cause) =>
          new ZeroCacheError({
            message: "Could not set the container's idle timeout",
            cause,
          }),
      }).pipe(
        Effect.tapError(() =>
          isRunning(container).pipe(
            Effect.flatMap((live) => (live ? Effect.void : Effect.logWarning(allocationFailed))),
          ),
        ),
      );
    },
  );
}

/** The container counts as running before zero-cache opens its port. */
const waitUntilListening = Effect.fn(probe)(function* (container: CacheContainer) {
  const port = yield* getPort(container);
  yield* Effect.tryPromise({
    try: async (signal) => {
      const response = await port.fetch("http://zero-cache/", { signal });
      await response.body?.cancel();
    },
    catch: (cause) => new ZeroCacheError({ message: "zero-cache is not listening", cause }),
  }).pipe(Effect.retry({ schedule: Schedule.spaced("500 millis"), times: 119 }));
});

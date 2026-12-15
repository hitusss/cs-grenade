/// <reference types="@cloudflare/workers-types" />

import { DurableObject } from "cloudflare:workers";
import * as Config from "effect/Config";
import * as ConfigProvider from "effect/ConfigProvider";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Metric from "effect/Metric";
import * as Redacted from "effect/Redacted";
import * as Schedule from "effect/Schedule";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";

import { runRequest, workerTelemetry, type TelemetryBindings } from "@cs-grenade/observability";

import { fields, zeroFields, zeroMetrics } from "@/telemetry-names";
import { Readiness, waitSpan } from "./readiness.ts";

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
  private readonly connections = new ZeroCacheProxy();

  override fetch(request: Request): Promise<Response> {
    return runRequest(telemetry, this.env, this.ctx, request, "/api/sync/:version/connect", () =>
      this.connections
        .connect(request, this.ctx.container)
        .pipe(
          Effect.provideService(
            ConfigProvider.ConfigProvider,
            ConfigProvider.fromUnknown(Struct.pick(this.env, containerKeys)),
          ),
        ),
    );
  }
}

interface CacheContainer extends Pick<Container, "running" | "start" | "setInactivityTimeout"> {
  getTcpPort(port: number): Pick<Fetcher, "fetch">;
}

export class ZeroCacheProxy {
  private readonly readiness = new Readiness<ZeroCacheError>();
  private startup: Deferred.Deferred<void, ZeroCacheError | Config.ConfigError> | undefined;

  readonly connect = Effect.fn(proxy)(
    { self: this },
    function* (request: Request, container: CacheContainer | undefined) {
      if (container === undefined) {
        return yield* new ZeroCacheError({
          message: "ZeroCache has no container attached",
        });
      }
      yield* Effect.annotateCurrentSpan(zeroFields.coldStart, !container.running);
      yield* this.ensureRunning(container);
      yield* this.readiness.wait(() => waitUntilListening(container.getTcpPort(zeroPort)));
      const port = container.getTcpPort(zeroPort);
      return yield* Effect.tryPromise({
        try: () => port.fetch(request.url.replace(/^https:/, "http:"), request),
        catch: (cause) => new ZeroCacheError({ message: "Could not reach zero-cache", cause }),
      });
    },
  );

  private readonly ensureRunning = Effect.fn(ensureRunning)(
    { self: this },
    function* (container: CacheContainer) {
      if (this.startup) return yield* Deferred.await(this.startup);
      if (container.running) return;
      const pending = Deferred.makeUnsafe<void, ZeroCacheError | Config.ConfigError>();
      this.startup = pending;
      return yield* this.startContainer(container).pipe(
        Effect.retry({
          schedule: Schedule.exponential("500 millis"),
          times: 3,
          while: (error) => error._tag === "ZeroCacheError" && !container.running,
        }),
        Effect.onExit((exit) => {
          this.startup = undefined;
          return Deferred.done(pending, exit);
        }),
      );
    },
  );

  private readonly startContainer = Effect.fn(startContainer)(
    { self: this },
    function* (container: CacheContainer) {
      if (container.running) return;
      const config = yield* containerConfig;
      yield* Effect.logInfo(starting);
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
      });
      this.readiness.reset();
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
          container.running ? Effect.void : Effect.logWarning(allocationFailed),
        ),
      );
    },
  );
}

/** The container counts as running before zero-cache opens its port. */
const waitUntilListening = Effect.fn(probe)(function* (port: Pick<Fetcher, "fetch">) {
  yield* Effect.tryPromise({
    try: async (signal) => {
      const response = await port.fetch("http://zero-cache/", { signal });
      await response.body?.cancel();
    },
    catch: (cause) => new ZeroCacheError({ message: "zero-cache is not listening", cause }),
  }).pipe(Effect.retry({ schedule: Schedule.spaced("500 millis"), times: 119 }));
});

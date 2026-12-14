/// <reference types="@cloudflare/workers-types" />

import { DurableObject } from "cloudflare:workers";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Metric from "effect/Metric";
import * as Schedule from "effect/Schedule";
import * as Schema from "effect/Schema";

import { runRequest, workerTelemetry, type TelemetryBindings } from "@cs-grenade/observability";

import { fields, zeroFields, zeroMetrics } from "../../telemetry-names.ts";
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

export interface ZeroCacheBindings extends TelemetryBindings {
  ZERO_UPSTREAM_DB: string;
  ZERO_ADMIN_PASSWORD: string;
  ZERO_API_KEY: string;
  ZERO_QUERY_URL: string;
  ZERO_MUTATE_URL: string;
}

const starts = Metric.counter(zeroMetrics.starts, { incremental: true });
const starting = "Starting zero-cache";
const allocationFailed = "Zero-cache stopped during startup";
const proxy = "ZeroCache.proxy";
const telemetry = workerTelemetry("zero-cache", {
  operations: [proxy, waitSpan],
  messages: [starting, allocationFailed],
  fields: [...Object.values(zeroFields), fields.outcome],
  metrics: Object.values(zeroMetrics),
  errors: { [ZeroCacheError.identifier]: "sync" },
});

export class ZeroCache extends DurableObject<ZeroCacheBindings> {
  private readonly readiness = new Readiness<ZeroCacheError>();
  private startup: Deferred.Deferred<void, ZeroCacheError> | undefined;

  override fetch(request: Request): Promise<Response> {
    return runRequest(telemetry, this.env, this.ctx, request, "/api/sync/:version/connect", () =>
      this.proxy(request),
    );
  }

  private proxy(request: Request) {
    return Effect.gen({ self: this }, function* () {
      const container = this.ctx.container;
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
    }).pipe(Effect.withSpan(proxy));
  }

  private ensureRunning(container: Container) {
    return Effect.suspend(() => {
      if (this.startup) return Deferred.await(this.startup);
      if (container.running) return Effect.void;
      const pending = Deferred.makeUnsafe<void, ZeroCacheError>();
      this.startup = pending;
      return this.startContainer(container).pipe(
        Effect.retry({
          schedule: Schedule.exponential("500 millis"),
          times: 3,
          while: () => !container.running,
        }),
        Effect.onExit((exit) => {
          this.startup = undefined;
          return Deferred.done(pending, exit);
        }),
      );
    });
  }

  private startContainer(container: Container) {
    return Effect.gen({ self: this }, function* () {
      if (container.running) return;
      yield* Effect.logInfo(starting);
      container.start({
        enableInternet: true,
        env: {
          ZERO_UPSTREAM_DB: this.env.ZERO_UPSTREAM_DB,
          ZERO_ADMIN_PASSWORD: this.env.ZERO_ADMIN_PASSWORD,
          ZERO_QUERY_URL: this.env.ZERO_QUERY_URL,
          ZERO_MUTATE_URL: this.env.ZERO_MUTATE_URL,
          ZERO_QUERY_API_KEY: this.env.ZERO_API_KEY,
          ZERO_MUTATE_API_KEY: this.env.ZERO_API_KEY,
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
    });
  }
}

/** The container counts as running before zero-cache opens its port. */
const waitUntilListening = (port: Fetcher) =>
  Effect.tryPromise({
    try: async (signal) => {
      const response = await port.fetch("http://zero-cache/", { signal });
      await response.body?.cancel();
    },
    catch: (cause) => new ZeroCacheError({ message: "zero-cache is not listening", cause }),
  }).pipe(Effect.retry({ schedule: Schedule.spaced("500 millis"), times: 119 }));

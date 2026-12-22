/// <reference types="@cloudflare/workers-types" />

import { DurableObject } from "cloudflare:workers";
import {
  Config,
  ConfigProvider,
  Deferred,
  Effect,
  Metric,
  Option,
  Record,
  Redacted,
  Schedule,
  Schema,
  Struct,
} from "effect";

import {
  requestFields,
  runRequest,
  runWorker,
  workerTelemetry,
  type TelemetryBindings,
} from "@cs-grenade/observability";
import { zeroPublication } from "@cs-grenade/sync/publication";

import { Readiness, type RunShared } from "./readiness.ts";
import { zeroCache } from "./telemetry-names.ts";

const zeroPort = 4848;
const idleTimeoutMs = 15 * 60_000;
const authRecheckSeconds = 30;

const ZeroCacheFailure = Schema.TaggedUnion({
  ContainerMissing: {},
  InspectionFailed: { cause: Schema.Defect() },
  PortUnavailable: { cause: Schema.Defect() },
  StartupTimedOut: {},
  ForwardFailed: { cause: Schema.Defect() },
  StartFailed: { cause: Schema.Defect() },
  IdleTimeoutFailed: { cause: Schema.Defect() },
  ProbeFailed: { cause: Schema.Defect() },
});
type ZeroCacheFailure = typeof ZeroCacheFailure.Type;

export class ZeroCacheError extends Schema.TaggedError<
  ZeroCacheError,
  { readonly brand: unique symbol }
>()("ZeroCacheError", {
  reason: ZeroCacheFailure,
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
  extends TelemetryBindings, globalThis.Record<(typeof containerKeys)[number], string> {}

const starts = Metric.counter(zeroCache.metrics.starts, { incremental: true });
const { operations, messages } = zeroCache;

const failureMessages = {
  ContainerMissing:
    "Sync connection failed because zero-cache has no container. Check the container binding.",
  InspectionFailed:
    "Sync connection failed because the container status could not be read. Inspect the zero-cache container logs.",
  PortUnavailable:
    "Sync connection failed because the zero-cache port is unavailable. Check port 4848 on the container.",
  StartupTimedOut:
    "Sync connection failed because zero-cache did not become ready within a minute. Inspect the container startup logs.",
  ForwardFailed:
    "Sync connection failed because the request could not reach the zero-cache container. Inspect the container logs.",
  StartFailed:
    "Sync connection failed because the zero-cache container could not start. Inspect the container startup logs.",
  IdleTimeoutFailed:
    "Sync connection failed because the container idle timeout could not be set. Inspect the container logs.",
  ProbeFailed:
    "Sync connection failed because the zero-cache readiness probe failed. Check whether the container is listening on port 4848.",
} satisfies globalThis.Record<ZeroCacheFailure["_tag"], string>;

const telemetry = workerTelemetry("zero-cache", {
  operations: Record.values(operations),
  messages: Record.values(messages),
  fields: Record.values(zeroCache.fields),
  metrics: Record.values(zeroCache.metrics),
  failureMessages,
  errors: {
    ...Record.map(failureMessages, () => "sync" as const),
    [ZeroCacheError.identifier]: "sync",
    ConfigError: "configuration",
  },
});

export class ZeroCache extends DurableObject<ZeroCacheBindings> {
  private readonly connections = new ZeroCacheProxy((work) => {
    const provider = ConfigProvider.fromUnknown(Struct.pick(this.env, containerKeys));
    this.ctx.waitUntil(
      runWorker(telemetry, {
        env: this.env,
        lifetime: this.ctx,
        program: Effect.provideService(work, ConfigProvider.ConfigProvider, provider),
      }),
    );
  });

  override fetch(request: Request): Promise<Response> {
    return runRequest(telemetry, {
      env: this.env,
      lifetime: this.ctx,
      request,
      route: "/api/sync/:version/connect",
      handle: () =>
        this.connections
          .connect(request, this.ctx.container)
          .pipe(
            Effect.tapErrorTag("ZeroCacheError", ({ reason }) =>
              Effect.annotateCurrentSpan(requestFields.errorType, reason._tag),
            ),
          ),
    });
  }
}

interface CacheContainer extends Pick<Container, "running" | "start" | "setInactivityTimeout"> {
  getTcpPort(port: number): Pick<Fetcher, "fetch">;
}

type StartupError = ZeroCacheError | Config.ConfigError;

const isRunning = (container: CacheContainer) =>
  Effect.try({
    try: () => container.running,
    catch: (cause) =>
      new ZeroCacheError({ reason: ZeroCacheFailure.cases.InspectionFailed.make({ cause }) }),
  });

const getPort = (container: CacheContainer) =>
  Effect.try({
    try: () => container.getTcpPort(zeroPort),
    catch: (cause) =>
      new ZeroCacheError({ reason: ZeroCacheFailure.cases.PortUnavailable.make({ cause }) }),
  });

const deadline = Effect.timeoutOrElse({
  duration: "1 minute",
  orElse: () =>
    Effect.fail(new ZeroCacheError({ reason: ZeroCacheFailure.cases.StartupTimedOut.make({}) })),
});

export class ZeroCacheProxy {
  private readonly readiness: Readiness<StartupError>;
  private startup = Option.none<Deferred.Deferred<void, StartupError>>();

  private readonly runShared: RunShared;

  constructor(runShared: RunShared) {
    this.runShared = runShared;
    this.readiness = new Readiness(runShared);
  }

  readonly connect = Effect.fn(operations.proxy)(
    { self: this },
    function* (request: Request, container: CacheContainer | undefined) {
      if (container === undefined) {
        return yield* new ZeroCacheError({
          reason: ZeroCacheFailure.cases.ContainerMissing.make({}),
        });
      }

      yield* this.ensureRunning(container);
      yield* this.readiness.wait(
        Effect.suspend(() =>
          Option.match(this.startup, { onSome: Deferred.await, onNone: () => Effect.void }),
        ).pipe(Effect.andThen(waitUntilListening(container)), deadline),
      );
      const port = yield* getPort(container);

      return yield* Effect.tryPromise({
        try: () => port.fetch(request.url.replace(/^https:/, "http:"), request),
        catch: (cause) =>
          new ZeroCacheError({ reason: ZeroCacheFailure.cases.ForwardFailed.make({ cause }) }),
      });
    },
  );

  private readonly ensureRunning = Effect.fn(operations.ensureRunning)(
    { self: this },
    function* (container: CacheContainer) {
      const running = yield* isRunning(container);
      yield* Effect.annotateCurrentSpan(zeroCache.fields.coldStart, !running);
      if (Option.isSome(this.startup)) {
        return yield* Deferred.await(this.startup.value);
      }

      if (running) {
        return;
      }

      const pending = Deferred.makeUnsafe<void, StartupError>();
      this.startup = Option.some(pending);
      this.readiness.reset();
      this.runShared(
        this.startContainer(container).pipe(
          Effect.retry({
            schedule: Schedule.exponential("500 millis"),
            times: 3,
            while: (error) =>
              error._tag === "ZeroCacheError"
                ? Effect.map(isRunning(container), (live) => !live)
                : Effect.succeed(false),
          }),
          deadline,
          Effect.ensuring(
            Effect.sync(() => {
              this.startup = Option.none();
            }),
          ),
          Deferred.into(pending),
          Effect.asVoid,
        ),
      );

      return yield* Deferred.await(pending);
    },
  );

  private readonly startContainer = Effect.fn(operations.startContainer)(
    { self: this },
    function* (container: CacheContainer) {
      const running = yield* isRunning(container);
      if (running) {
        return;
      }

      const config = yield* containerConfig;
      yield* Effect.logInfo(messages.starting);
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
              ZERO_AUTH_RETRANSFORM_INTERVAL_SECONDS: globalThis.String(authRecheckSeconds),
              ZERO_AUTH_REVALIDATE_INTERVAL_SECONDS: globalThis.String(authRecheckSeconds),
              ZERO_ALLOW_LEGACY_QUERIES: "false",
              ZERO_ENABLE_CRUD_MUTATIONS: "false",
              ZERO_APP_ID: "zero",
              ZERO_APP_PUBLICATIONS: zeroPublication,
              // The container disk is ephemeral; the replica is rebuilt on start.
              ZERO_REPLICA_FILE: "/tmp/zero.db",
              ZERO_NUM_SYNC_WORKERS: "1",
            },
          }),
        catch: (cause) =>
          new ZeroCacheError({ reason: ZeroCacheFailure.cases.StartFailed.make({ cause }) }),
      });
      yield* Metric.update(starts, 1);
      yield* Effect.tryPromise({
        try: () => container.setInactivityTimeout(idleTimeoutMs),
        catch: (cause) =>
          new ZeroCacheError({
            reason: ZeroCacheFailure.cases.IdleTimeoutFailed.make({ cause }),
          }),
      }).pipe(
        Effect.tapError(() =>
          Effect.gen(function* () {
            const live = yield* isRunning(container);
            if (!live) {
              yield* Effect.logWarning(messages.allocationFailed);
            }
          }),
        ),
      );
    },
  );
}

// The container counts as running before zero-cache opens its port.
const waitUntilListening = Effect.fn(operations.probe)(function* (container: CacheContainer) {
  const port = yield* getPort(container);
  yield* Effect.tryPromise({
    try: async (signal) => {
      const response = await port.fetch("http://zero-cache/", { signal });
      await response.body?.cancel();
    },
    catch: (cause) =>
      new ZeroCacheError({ reason: ZeroCacheFailure.cases.ProbeFailed.make({ cause }) }),
  }).pipe(Effect.retry({ schedule: Schedule.spaced("500 millis"), times: 119 }));
});

/// <reference types="@cloudflare/workers-types" />

import { DurableObject } from "cloudflare:workers";
import {
  Config,
  ConfigProvider,
  Deferred,
  Effect,
  Metric,
  Option,
  pipe,
  Record,
  Redacted,
  Schedule,
  Schema,
  String,
  Struct,
} from "effect";

import {
  requestFields,
  runRequest,
  runWorker,
  telemetryKeys,
  workerTelemetry,
  type TelemetryBindings,
} from "@cs-grenade/observability";
import { zeroPublication } from "@cs-grenade/sync/publication";

import { connectingUserOf } from "./connecting-user.ts";
import { ConnectionLimits, type ConnectionSlot } from "./connection-limits.ts";
import { Readiness, type RunShared } from "./readiness.ts";
import { refuseTooManyConnections } from "./refused-socket.ts";
import { relaySocket } from "./socket-relay.ts";
import { zeroCache } from "./telemetry-names.ts";
import { zeroTelemetryEnv } from "./zero-telemetry.ts";

const zeroPort = 4848;
const idleTimeoutMs = 15 * 60_000;
const idleTimeoutRenewal = "5 minutes";
const authRecheckSeconds = 30;

const ZeroCacheFailure = Schema.TaggedUnion({
  UserMissing: {},
  ContainerMissing: {},
  ImageMissing: {},
  InspectionFailed: { cause: Schema.Defect() },
  PortUnavailable: { cause: Schema.Defect() },
  StartupTimedOut: {},
  ForwardFailed: { cause: Schema.Defect() },
  StartFailed: { cause: Schema.Defect() },
  StopFailed: { cause: Schema.Defect() },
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
  UserMissing:
    "Sync connection failed because the request names no signed-in user. Check that the Server forwards the user ID to zero-cache.",
  ContainerMissing:
    "Sync connection failed because zero-cache has no container. Check the container binding.",
  ImageMissing:
    "Sync connection failed because the container has no zero-cache image. Check the images attached to the Durable Object class.",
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
  StopFailed: "The outdated zero-cache container could not be stopped. Check the container status.",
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
    const provider = ConfigProvider.fromUnknown(
      Struct.pick(this.env, [...containerKeys, ...telemetryKeys]),
    );
    this.ctx.waitUntil(
      runWorker(telemetry, {
        env: this.env,
        lifetime: this.ctx,
        program: Effect.provideService(work, ConfigProvider.ConfigProvider, provider),
      }),
    );
  });

  constructor(ctx: DurableObjectState, env: ZeroCacheBindings) {
    super(ctx, env);

    if (ctx.container !== undefined) {
      this.connections.renewIdleTimeout(ctx.container);
    }
  }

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

interface CacheContainer extends Pick<
  Container,
  "images" | "running" | "start" | "destroy" | "setInactivityTimeout"
> {
  inspect(): Promise<Pick<ContainerInfo, "image"> | null>;
  getTcpPort(port: number): Pick<Fetcher, "fetch">;
}

type StartupError = ZeroCacheError | Config.ConfigError;

const isRunning = (container: CacheContainer) =>
  Effect.try({
    try: () => container.running,
    catch: (cause) =>
      new ZeroCacheError({ reason: ZeroCacheFailure.cases.InspectionFailed.make({ cause }) }),
  });

const getImage = (container: CacheContainer) =>
  Effect.try({
    try: () => Option.fromNullishOr(container.images["ZeroImage"]),
    catch: (cause) =>
      new ZeroCacheError({ reason: ZeroCacheFailure.cases.InspectionFailed.make({ cause }) }),
  }).pipe(
    Effect.flatMap(
      Option.match({
        onNone: () =>
          Effect.fail(new ZeroCacheError({ reason: ZeroCacheFailure.cases.ImageMissing.make({}) })),
        onSome: Effect.succeed,
      }),
    ),
  );

const getRunningImage = (container: CacheContainer) =>
  Effect.tryPromise({
    try: () => container.inspect(),
    catch: (cause) =>
      new ZeroCacheError({ reason: ZeroCacheFailure.cases.InspectionFailed.make({ cause }) }),
  }).pipe(
    Effect.map((info) =>
      pipe(
        Option.fromNullishOr(info),
        Option.map(({ image }) => image),
        // Cloudflare reports an empty image while the container is starting.
        Option.filter(String.isNonEmpty),
      ),
    ),
  );

const getPort = (container: CacheContainer) =>
  Effect.try({
    try: () => container.getTcpPort(zeroPort),
    catch: (cause) =>
      new ZeroCacheError({ reason: ZeroCacheFailure.cases.PortUnavailable.make({ cause }) }),
  });

const setIdleTimeout = (container: CacheContainer) =>
  Effect.tryPromise({
    try: () => container.setInactivityTimeout(idleTimeoutMs),
    catch: (cause) =>
      new ZeroCacheError({ reason: ZeroCacheFailure.cases.IdleTimeoutFailed.make({ cause }) }),
  });

const startupRetries = Schedule.min([
  Schedule.exponential("500 millis"),
  Schedule.spaced("5 seconds"),
]);

const deadline = Effect.timeoutOrElse({
  duration: "1 minute",
  orElse: () =>
    Effect.fail(new ZeroCacheError({ reason: ZeroCacheFailure.cases.StartupTimedOut.make({}) })),
});

export class ZeroCacheProxy {
  private readonly readiness: Readiness<StartupError>;
  private startup = Option.none<Deferred.Deferred<void, StartupError>>();
  private runsDeployedImage = false;
  private readonly limits = new ConnectionLimits();
  private openSockets = 0;
  private allClosed = Deferred.makeUnsafe<void>();

  private readonly runShared: RunShared;

  constructor(runShared: RunShared) {
    this.runShared = runShared;
    this.readiness = new Readiness(runShared);
  }

  // Cloudflare drops the idle timeout when the Durable Object restarts, even if the container lives on.
  // Its countdown can also run out while a WebSocket is still open.
  renewIdleTimeout(container: CacheContainer) {
    this.runShared(
      Effect.gen(function* () {
        const running = yield* isRunning(container);
        if (!running) {
          return;
        }

        yield* setIdleTimeout(container).pipe(
          Effect.retry({
            schedule: Schedule.exponential("500 millis"),
            times: 3,
            while: () => isRunning(container),
          }),
        );
      }).pipe(
        deadline,
        Effect.catchTag("ZeroCacheError", () => Effect.logWarning(messages.idleTimeoutNotRenewed)),
      ),
    );
  }

  readonly connect = Effect.fn(operations.proxy)(
    { self: this },
    function* (request: Request, container: CacheContainer | undefined) {
      const userID = connectingUserOf(request);
      if (Option.isNone(userID)) {
        return yield* new ZeroCacheError({ reason: ZeroCacheFailure.cases.UserMissing.make({}) });
      }

      const slot = this.limits.reserve(userID.value);
      if (Option.isNone(slot)) {
        return refuseTooManyConnections(request);
      }

      return yield* this.open(request, { container, slot: slot.value }).pipe(
        Effect.onError(() => Effect.sync(slot.value.release)),
      );
    },
  );

  private readonly open = Effect.fnUntraced(
    { self: this },
    function* (
      request: globalThis.Request,
      {
        container,
        slot,
      }: { readonly container: CacheContainer | undefined; readonly slot: ConnectionSlot },
    ) {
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

      const response = yield* Effect.tryPromise({
        try: () => port.fetch(request.url.replace(/^https:/, "http:"), request),
        catch: (cause) =>
          new ZeroCacheError({ reason: ZeroCacheFailure.cases.ForwardFailed.make({ cause }) }),
      });

      return Option.match(Option.fromNullishOr(response.webSocket), {
        onNone: () => {
          slot.release();

          return response;
        },
        onSome: (upstream) => {
          this.socketOpened(container);

          return relaySocket(response, {
            upstream,
            slot,
            onClosed: () => this.socketClosed(container),
          });
        },
      });
    },
  );

  private socketOpened(container: CacheContainer) {
    this.openSockets++;
    if (this.openSockets > 1) {
      return;
    }

    this.allClosed = Deferred.makeUnsafe<void>();
    this.runShared(
      Effect.sync(() => this.renewIdleTimeout(container)).pipe(
        Effect.repeat(Schedule.spaced(idleTimeoutRenewal)),
        Effect.raceFirst(Deferred.await(this.allClosed)),
        Effect.asVoid,
      ),
    );
  }

  private socketClosed(container: CacheContainer) {
    this.openSockets--;
    if (this.openSockets === 0) {
      Deferred.doneUnsafe(this.allClosed, Effect.void);
      this.renewIdleTimeout(container);
    }
  }

  private readonly ensureRunning = Effect.fn(operations.ensureRunning)(
    { self: this },
    function* (container: CacheContainer) {
      const running = yield* isRunning(container);
      yield* Effect.annotateCurrentSpan(zeroCache.fields.coldStart, !running);
      if (Option.isSome(this.startup)) {
        return yield* Deferred.await(this.startup.value);
      }

      if (running && this.runsDeployedImage) {
        return;
      }

      const pending = Deferred.makeUnsafe<void, StartupError>();
      this.startup = Option.some(pending);
      this.readiness.reset();
      this.runShared(
        this.stopOutdated(container).pipe(
          Effect.andThen(
            this.startContainer(container).pipe(
              Effect.retry({
                schedule: startupRetries,
                while: (error) =>
                  error._tag === "ZeroCacheError" &&
                  !ZeroCacheFailure.guards.ImageMissing(error.reason)
                    ? Effect.map(isRunning(container), (live) => !live)
                    : Effect.succeed(false),
              }),
            ),
          ),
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

  // A deploy restarts the Durable Object but leaves its container on the old image.
  private readonly stopOutdated = Effect.fn(operations.stopOutdated)(
    { self: this },
    function* (container: CacheContainer) {
      const running = yield* isRunning(container);
      if (!running) {
        return;
      }

      const deployedImage = yield* getImage(container);
      const runningImage = yield* getRunningImage(container);
      if (Option.isNone(runningImage)) {
        return;
      }

      if (runningImage.value === deployedImage) {
        this.runsDeployedImage = true;
        return;
      }

      yield* Effect.logInfo(messages.stoppingOutdated);
      yield* Effect.tryPromise({
        try: () => container.destroy(),
        catch: (cause) =>
          new ZeroCacheError({ reason: ZeroCacheFailure.cases.StopFailed.make({ cause }) }),
      });
    },
    Effect.catchTag("ZeroCacheError", () => Effect.logWarning(messages.outdatedNotStopped)),
  );

  private readonly startContainer = Effect.fn(operations.startContainer)(
    { self: this },
    function* (container: CacheContainer) {
      const running = yield* isRunning(container);
      if (running) {
        return;
      }

      const config = yield* containerConfig;
      const telemetryEnv = yield* zeroTelemetryEnv;
      const image = yield* getImage(container);
      yield* Effect.logInfo(messages.starting);
      yield* Effect.try({
        try: () =>
          container.start({
            image,
            instance: "standard-2",
            enableInternet: true,
            env: {
              ...telemetryEnv,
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
              // Zero waits 20 seconds by default for the previous container to reclaim its slot.
              ZERO_UPSTREAM_PG_RESUME_ORPHANED_SLOT_GRACE_PERIOD_MS: "0",
              ZERO_NUM_SYNC_WORKERS: "1",
              // This is Zero's usage reporting to Rocicorp, not our Axiom export.
              ZERO_ENABLE_TELEMETRY: "false",
            },
          }),
        catch: (cause) =>
          new ZeroCacheError({ reason: ZeroCacheFailure.cases.StartFailed.make({ cause }) }),
      });
      this.runsDeployedImage = true;
      yield* Metric.update(starts, 1);
      yield* setIdleTimeout(container).pipe(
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
  }).pipe(Effect.retry({ schedule: Schedule.spaced("100 millis"), times: 599 }));
});

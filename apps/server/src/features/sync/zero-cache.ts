/// <reference types="@cloudflare/workers-types" />

import { DurableObject } from "cloudflare:workers";
import {
  type Config,
  ConfigProvider,
  Deferred,
  Effect,
  Metric,
  Option,
  Record,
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
import { errorCodeAttributesOf } from "@cs-grenade/observability/error-code";

import { connectingUserOf } from "./connecting-user.ts";
import { ConnectionLimits, type ConnectionSlot } from "./connection-limits.ts";
import { containerEnv, containerKeys, settingsHashOf } from "./container-env.ts";
import { Readiness, type RunShared } from "./readiness.ts";
import { recordRefusal } from "./refusal-telemetry.ts";
import { refuseTooManyConnections } from "./refused-socket.ts";
import { relaySocket } from "./socket-relay.ts";
import { zeroCache } from "./telemetry-names.ts";

const zeroPort = 4848;
const settingsLabel = "settings";
const idleTimeoutMs = 15 * 60_000;
const idleTimeoutRenewal = "5 minutes";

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

  override fetch(request: globalThis.Request): Promise<Response> {
    return runRequest(telemetry, {
      env: this.env,
      lifetime: this.ctx,
      request,
      route: "/api/sync/:version/connect",
      handle: () =>
        Effect.gen({ self: this }, function* () {
          const { container } = this.ctx;
          if (container !== undefined) {
            const coldStart = yield* this.connections.isColdStart(container);
            yield* Effect.annotateCurrentSpan(zeroCache.fields.coldStart, coldStart);
          }

          return yield* this.connections.connect(request, container);
        }).pipe(
          Effect.tapErrorTag("ZeroCacheError", ({ reason }) =>
            Effect.annotateCurrentSpan({
              [requestFields.errorType]: reason._tag,
              ...errorCodeAttributesOf(reason),
            }),
          ),
        ),
    });
  }
}

interface CacheContainer extends Pick<
  Container,
  "images" | "running" | "start" | "destroy" | "setInactivityTimeout"
> {
  inspect(): Promise<ContainerInfo | null>;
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

const inspectStarted = (container: CacheContainer) =>
  Effect.tryPromise({
    try: () => container.inspect(),
    catch: (cause) =>
      new ZeroCacheError({ reason: ZeroCacheFailure.cases.InspectionFailed.make({ cause }) }),
  }).pipe(
    Effect.map((info) =>
      // Cloudflare reports an empty image while the container is starting.
      Option.filter(Option.fromNullishOr(info), ({ image }) => String.isNonEmpty(image)),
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

const startupResult = Schema.declare(Deferred.isDeferred<void, StartupError>);

const StartupPhase = Schema.TaggedUnion({
  Idle: {},
  Preparing: { result: startupResult },
  Starting: { result: startupResult },
  WarmingUp: {},
});
type StartupPhase = typeof StartupPhase.Type;

const awaitStartup = StartupPhase.match({
  Idle: () => Effect.void,
  Preparing: ({ result }) => Deferred.await(result),
  Starting: ({ result }) => Deferred.await(result),
  WarmingUp: () => Effect.void,
});

export class ZeroCacheProxy {
  private readonly readiness: Readiness<StartupError>;
  private phase: StartupPhase = StartupPhase.cases.Idle.make({});
  private isUpToDate = false;
  private readonly limits = new ConnectionLimits();
  private openSockets = 0;
  private allClosed = Deferred.makeUnsafe<void>();

  private readonly runShared: RunShared;

  constructor(runShared: RunShared) {
    this.runShared = runShared;
    this.readiness = new Readiness(runShared);
  }

  readonly isColdStart = Effect.fnUntraced(
    { self: this },
    function* (container: CacheContainer) {
      const running = yield* isRunning(container);

      return !running || !StartupPhase.guards.Idle(this.phase);
    },
    Effect.orElseSucceed(() => false),
  );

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
    function* (request: globalThis.Request, container: CacheContainer | undefined) {
      const userID = connectingUserOf(request);
      if (Option.isNone(userID)) {
        return yield* new ZeroCacheError({ reason: ZeroCacheFailure.cases.UserMissing.make({}) });
      }

      const slot = this.limits.reserve(userID.value);
      if (Option.isNone(slot)) {
        yield* recordRefusal("too_many_connections");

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
        Effect.suspend(() => awaitStartup(this.phase)).pipe(
          Effect.andThen(waitUntilListening(container)),
          deadline,
        ),
      );
      if (StartupPhase.guards.WarmingUp(this.phase)) {
        this.phase = StartupPhase.cases.Idle.make({});
      }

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
      if (StartupPhase.guards.Preparing(this.phase) || StartupPhase.guards.Starting(this.phase)) {
        return yield* Deferred.await(this.phase.result);
      }

      if (running && this.isUpToDate) {
        return;
      }

      const pending = Deferred.makeUnsafe<void, StartupError>();
      this.phase = StartupPhase.cases.Preparing.make({ result: pending });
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
              this.phase = StartupPhase.guards.Starting(this.phase)
                ? StartupPhase.cases.WarmingUp.make({})
                : StartupPhase.cases.Idle.make({});
            }),
          ),
          Deferred.into(pending),
          Effect.asVoid,
        ),
      );

      return yield* Deferred.await(pending);
    },
  );

  // A deploy restarts the Durable Object but leaves its container on the old image and settings.
  private readonly stopOutdated = Effect.fn(operations.stopOutdated)(
    { self: this },
    function* (container: CacheContainer) {
      const running = yield* isRunning(container);
      if (!running) {
        return;
      }

      const started = yield* inspectStarted(container);
      if (Option.isNone(started)) {
        return;
      }

      const { image, labels } = started.value;
      const deployedImage = yield* getImage(container);
      const env = yield* containerEnv;
      if (image === deployedImage && labels[settingsLabel] === settingsHashOf(env)) {
        this.isUpToDate = true;
        return;
      }

      yield* Effect.logInfo(messages.stoppingOutdated);
      yield* Effect.tryPromise({
        try: () => container.destroy(),
        catch: (cause) =>
          new ZeroCacheError({ reason: ZeroCacheFailure.cases.StopFailed.make({ cause }) }),
      });
    },
    Effect.catchTag(["ZeroCacheError", "ConfigError"], () =>
      Effect.logWarning(messages.outdatedNotStopped),
    ),
  );

  private readonly startContainer = Effect.fn(operations.startContainer)(
    { self: this },
    function* (container: CacheContainer) {
      const running = yield* isRunning(container);
      if (running) {
        return;
      }

      const env = yield* containerEnv;
      const image = yield* getImage(container);
      yield* Effect.logInfo(messages.starting);
      yield* Effect.try({
        try: () =>
          container.start({
            image,
            instance: "standard-2",
            enableInternet: true,
            env,
            labels: { [settingsLabel]: settingsHashOf(env) },
          }),
        catch: (cause) =>
          new ZeroCacheError({ reason: ZeroCacheFailure.cases.StartFailed.make({ cause }) }),
      });
      this.isUpToDate = true;
      if (StartupPhase.guards.Preparing(this.phase)) {
        this.phase = StartupPhase.cases.Starting.make({ result: this.phase.result });
      }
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

/// <reference types="@cloudflare/workers-types" />

import type { Config } from "effect";
import type { CacheContainer } from "./cache-container.ts";
import type { ConnectionSlot } from "./connection-limits.ts";
import type { RunShared } from "./shared-work.ts";

import { Deferred, Effect, Match, Metric, Option, Schedule, Schema } from "effect";

import { failureAttributesOf } from "@cs-grenade/observability/policy";

import {
  inspectStarted,
  isRunning,
  loadImage,
  loadPort,
  setIdleTimeout,
  waitUntilListening,
} from "./cache-container.ts";
import { connectingUserOf } from "./connecting-user.ts";
import { ConnectionLimits } from "./connection-limits.ts";
import { containerEnv, settingsHashOf } from "./container-env.ts";
import { startupDeadline } from "./container-settings.ts";
import { Readiness } from "./readiness.ts";
import { recordRefusal } from "./refusal-telemetry.ts";
import { refuseTooManyConnections } from "./refused-socket.ts";
import { traceContinuation } from "./shared-work.ts";
import { relaySocket } from "./socket-relay.ts";
import { zeroCache } from "./telemetry-names.ts";
import { ZeroCacheError, ZeroCacheFailure } from "./zero-cache-errors.ts";
import { deployedVersionEnv } from "./zero-telemetry.ts";

const settingsLabel = "settings";
const idleTimeoutRenewal = "5 minutes";

const { operations, messages } = zeroCache;
const starts = Metric.counter(zeroCache.metrics.starts, { incremental: true });

const warnOfFailure = (message: string, failure: { readonly _tag: string }) =>
  Effect.annotateLogs(Effect.logWarning(message), failureAttributesOf(failure));

type StartupError = ZeroCacheError | Config.ConfigError;

const startupRetries = Schedule.min([
  Schedule.exponential("500 millis"),
  Schedule.spaced("5 seconds"),
]);

const deadline = Effect.timeoutOrElse({
  duration: startupDeadline,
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
    Effect.catchTag("ZeroCacheError", () => Effect.succeed(false)),
  );

  // Cloudflare drops the idle timeout when the Durable Object restarts, even if the container lives on.
  // https://developers.cloudflare.com/containers/api/durable-object-container/#setinactivitytimeout
  // Its countdown can also run out while a WebSocket is open, since an object without new requests is inactive.
  // https://developers.cloudflare.com/containers/concepts/architecture/#container-shutdown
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
        Effect.catchTag("ZeroCacheError", ({ reason }) =>
          warnOfFailure(messages.idleTimeoutNotRenewed, reason),
        ),
      ),
    );
  }

  readonly connect = Effect.fn(operations.proxy)(
    { self: this },
    function* (request: globalThis.Request, container: Option.Option<CacheContainer>) {
      const userId = connectingUserOf(request);
      if (Option.isNone(userId)) {
        return yield* new ZeroCacheError({ reason: ZeroCacheFailure.cases.UserMissing.make({}) });
      }

      const slot = this.limits.reserve(userId.value);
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
        container: attachedContainer,
        slot,
      }: { readonly container: Option.Option<CacheContainer>; readonly slot: ConnectionSlot },
    ) {
      if (Option.isNone(attachedContainer)) {
        return yield* new ZeroCacheError({
          reason: ZeroCacheFailure.cases.ContainerMissing.make({}),
        });
      }

      const container = attachedContainer.value;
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

      const port = yield* loadPort(container);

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
      const continueTrace = yield* traceContinuation;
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
                while: Match.valueTags({
                  ZeroCacheError: ({ reason }) =>
                    ZeroCacheFailure.guards.ImageMissing(reason)
                      ? Effect.succeed(false)
                      : Effect.map(isRunning(container), (live) => !live),
                  ConfigError: () => Effect.succeed(false),
                }),
              }),
            ),
          ),
          deadline,
          continueTrace,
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
  // https://developers.cloudflare.com/containers/configuration/scheduling-policy/#manage-updates-from-application-code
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
      const deployedImage = yield* loadImage(container);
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
    Effect.catchTags({
      ZeroCacheError: ({ reason }) => warnOfFailure(messages.outdatedNotStopped, reason),
      ConfigError: (error) => warnOfFailure(messages.outdatedNotStopped, error),
    }),
  );

  private readonly startContainer = Effect.fn(operations.startContainer)(
    { self: this },
    function* (container: CacheContainer) {
      const running = yield* isRunning(container);
      if (running) {
        return;
      }

      const env = yield* containerEnv;
      const version = yield* deployedVersionEnv;
      const image = yield* loadImage(container);
      yield* Effect.logInfo(messages.starting);
      yield* Effect.try({
        try: () =>
          container.start({
            image,
            instance: "standard-2",
            enableInternet: true,
            env: { ...env, ...version },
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
        Effect.tapError(({ reason }) =>
          Effect.gen(function* () {
            const live = yield* isRunning(container);
            if (!live) {
              yield* warnOfFailure(messages.allocationFailed, reason);
            }
          }),
        ),
      );
    },
  );
}

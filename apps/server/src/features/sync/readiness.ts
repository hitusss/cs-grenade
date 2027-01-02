import type { RunShared } from "./shared-work.ts";

import { Clock, Deferred, Effect, Exit, Metric, Schema } from "effect";

import { outcomeField, outcomeOf } from "@cs-grenade/observability/outcome";

import { traceContinuation } from "./shared-work.ts";
import { zeroCache } from "./telemetry-names.ts";

const readinessDuration = Metric.histogram(zeroCache.metrics.readiness, {
  boundaries: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10, 30, 60],
  attributes: { unit: "s" },
});

const readinessState = <E>() =>
  Schema.TaggedUnion({
    Idle: {},
    Probing: {
      result: Schema.declare(Deferred.isDeferred<void, E>),
      cancel: Schema.declare(Deferred.isDeferred<never, never>),
    },
    Ready: {},
  });

type ReadinessState<E> = ReturnType<typeof readinessState<E>>["Type"];

export class Readiness<E> {
  private generation = 0;
  private readonly State = readinessState<E>();
  private state: ReadinessState<E> = this.State.cases.Idle.make({});

  private readonly runShared: RunShared;

  constructor(runShared: RunShared) {
    this.runShared = runShared;
  }

  reset() {
    const previous = this.state;
    this.generation++;
    this.state = this.State.cases.Idle.make({});

    if (this.State.guards.Probing(previous)) {
      Deferred.doneUnsafe(previous.cancel, Effect.interrupt);
    }
  }

  wait(probe: Effect.Effect<void, E>) {
    return Effect.suspend(() =>
      this.State.guards.Ready(this.state) ? Effect.void : this.waitForProbe(probe),
    );
  }

  private readonly waitForProbe = Effect.fn(zeroCache.operations.waitUntilListening)(
    { self: this },
    function* (probe: Effect.Effect<void, E>) {
      const start = yield* Clock.currentTimeMillis;
      const continueTrace = yield* traceContinuation;
      const tracedProbe = continueTrace(probe);

      while (!this.State.guards.Ready(this.state)) {
        const generation = this.generation;
        const pending = this.State.guards.Probing(this.state)
          ? this.state
          : this.start(tracedProbe);
        const exit = yield* Effect.exit(Deferred.await(pending.result));
        if (generation !== this.generation) {
          continue;
        }

        const now = yield* Clock.currentTimeMillis;
        const elapsedMillis = now - start;
        yield* Metric.update(
          Metric.withAttributes(readinessDuration, { [outcomeField]: outcomeOf(exit) }),
          elapsedMillis / 1000,
        );

        return yield* exit;
      }
    },
  );

  private start(probe: Effect.Effect<void, E>) {
    const pending = this.State.cases.Probing.make({
      result: Deferred.makeUnsafe<void, E>(),
      cancel: Deferred.makeUnsafe<never>(),
    });
    this.state = pending;

    this.runShared(
      probe.pipe(
        Effect.raceFirst(Deferred.await(pending.cancel)),
        Effect.onExit((exit) =>
          Effect.sync(() => {
            if (this.state === pending) {
              this.state = Exit.isSuccess(exit)
                ? this.State.cases.Ready.make({})
                : this.State.cases.Idle.make({});
            }
          }),
        ),
        Deferred.into(pending.result),
        Effect.asVoid,
      ),
    );

    return pending;
  }
}

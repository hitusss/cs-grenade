import { Clock, Deferred, Effect, Exit, Metric } from "effect";

import { durationHistogram } from "@cs-grenade/observability/dependency";
import { outcomeField, outcomeOf } from "@cs-grenade/observability/outcome";

import { zeroCache } from "@/telemetry-names";

const readinessDuration = durationHistogram(zeroCache.metrics.readiness);

export type RunShared = (work: Effect.Effect<void>) => void;

export class Readiness<E> {
  private generation = 0;
  private state:
    | { result: Deferred.Deferred<void, E>; cancel: Deferred.Deferred<never> }
    | "ready"
    | undefined;

  private readonly runShared: RunShared;

  constructor(runShared: RunShared) {
    this.runShared = runShared;
  }

  reset() {
    const previous = this.state;
    this.generation++;
    this.state = undefined;
    if (previous && previous !== "ready") Deferred.doneUnsafe(previous.cancel, Effect.interrupt);
  }

  wait(probe: Effect.Effect<void, E>) {
    return Effect.suspend(() => (this.state === "ready" ? Effect.void : this.waitForProbe(probe)));
  }

  private readonly waitForProbe = Effect.fn(zeroCache.operations.waitUntilListening)(
    { self: this },
    function* (probe: Effect.Effect<void, E>) {
      const start = yield* Clock.currentTimeMillis;
      while (this.state !== "ready") {
        const generation = this.generation;
        const pending = this.state ?? this.start(probe);
        const exit = yield* Effect.exit(Deferred.await(pending.result));
        if (generation !== this.generation) continue;
        const elapsed = (yield* Clock.currentTimeMillis) - start;
        yield* Metric.update(
          Metric.withAttributes(readinessDuration, { [outcomeField]: outcomeOf(exit) }),
          elapsed / 1000,
        );
        return yield* exit;
      }
    },
  );

  private start(probe: Effect.Effect<void, E>) {
    const pending = {
      result: Deferred.makeUnsafe<void, E>(),
      cancel: Deferred.makeUnsafe<never>(),
    };
    this.state = pending;
    this.runShared(
      probe.pipe(
        Effect.raceFirst(Deferred.await(pending.cancel)),
        Effect.onExit((exit) =>
          Effect.sync(() => {
            if (this.state === pending) this.state = Exit.isSuccess(exit) ? "ready" : undefined;
          }),
        ),
        Deferred.into(pending.result),
        Effect.asVoid,
      ),
    );
    return pending;
  }
}

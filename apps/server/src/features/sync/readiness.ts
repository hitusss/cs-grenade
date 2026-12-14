import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";

export const waitSpan = "ZeroCache.waitUntilListening";

export class Readiness<E> {
  private generation = 0;
  private state: Fiber.Fiber<void, E> | "ready" | undefined;

  reset() {
    const previous = this.state;
    this.generation++;
    this.state = undefined;
    if (previous && previous !== "ready") previous.interruptUnsafe();
  }

  wait(probe: () => Effect.Effect<void, E>) {
    return Effect.suspend(() => {
      if (this.state === "ready") return Effect.void;
      return Effect.gen({ self: this }, function* () {
        while (this.state !== "ready") {
          const generation = this.generation;
          const pending = this.state ?? this.start(probe());
          const exit = yield* Fiber.await(pending);
          if (generation === this.generation) return yield* exit;
        }
      }).pipe(Effect.withSpan(waitSpan));
    });
  }

  private start(probe: Effect.Effect<void, E>) {
    const pending = Effect.runFork(probe);
    this.state = pending;
    pending.addObserver((exit) => {
      if (this.state === pending) this.state = exit._tag === "Success" ? "ready" : undefined;
    });
    return pending;
  }
}

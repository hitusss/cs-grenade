import { expect, it } from "@effect/vitest";
import { Deferred, Effect, Fiber, FiberSet, Metric, Option } from "effect";
import { vi } from "vite-plus/test";

import { Readiness } from "@/features/sync/readiness";

it.effect("disconnecting a client leaves the shared probe outside its request context", () =>
  Effect.gen(function* () {
    const readiness = new Readiness<never>(yield* FiberSet.makeRuntime());
    const listening = yield* Deferred.make<void>();
    const started = yield* Deferred.make<boolean>();
    const probe = vi.fn(() =>
      Effect.gen(function* () {
        const parent = yield* Effect.option(Effect.currentParentSpan);
        yield* Deferred.succeed(started, Option.isSome(parent));
        yield* Deferred.await(listening);
      }),
    );
    const wait = readiness.wait(Effect.suspend(probe));
    const first = yield* wait.pipe(Effect.withSpan("first.fetch"), Effect.forkScoped);
    expect(yield* Deferred.await(started)).toBe(false);
    yield* Fiber.interrupt(first);
    const second = yield* Effect.forkScoped(wait);
    yield* Deferred.succeed(listening, undefined);
    yield* Fiber.join(second);
    yield* wait;
    expect(probe).toHaveBeenCalledTimes(1);
  }),
);

it.effect("waiting connections follow the replacement probe across a container restart", () =>
  Effect.gen(function* () {
    const readiness = new Readiness<never>(yield* FiberSet.makeRuntime());
    const started = yield* Deferred.make<void>();
    const stopped = yield* Deferred.make<void>();
    const listening = yield* Deferred.make<void>();
    const firstProbe = Deferred.succeed(started, undefined).pipe(
      Effect.andThen(Effect.never),
      Effect.onInterrupt(() => Deferred.succeed(stopped, undefined)),
    );
    const probe = vi.fn(() => Deferred.await(listening)).mockReturnValueOnce(firstProbe);
    const wait = readiness.wait(Effect.suspend(probe));
    const first = yield* Effect.forkScoped(wait);
    yield* Deferred.await(started);
    readiness.reset();
    yield* Deferred.await(stopped);
    const second = yield* Effect.forkScoped(wait);
    expect(first.pollUnsafe()).toBeUndefined();
    yield* Deferred.succeed(listening, undefined);
    yield* Fiber.joinAll([first, second]);
    expect(probe).toHaveBeenCalledTimes(2);
  }),
);

it.effect("a failed probe can retry and a restarted container needs a fresh probe", () =>
  Effect.gen(function* () {
    const readiness = new Readiness<string>(yield* FiberSet.makeRuntime());
    const probe = vi.fn(() => Effect.void);
    const registry: Metric.MetricRegistry = new Map();
    const failed = yield* readiness
      .wait(Effect.fail("not listening"))
      .pipe(Effect.provideService(Metric.MetricRegistry, registry), Effect.flip);
    const snapshot = yield* Metric.snapshot.pipe(
      Effect.provideService(Metric.MetricRegistry, registry),
    );
    expect(snapshot).toContainEqual(
      expect.objectContaining({
        id: "zero.readiness.duration",
        attributes: expect.objectContaining({ outcome: "failure" }),
        state: expect.objectContaining({ count: 1 }),
      }),
    );
    expect(failed).toBe("not listening");
    const wait = readiness.wait(Effect.suspend(probe));
    yield* wait;
    readiness.reset();
    yield* wait;
    expect(probe).toHaveBeenCalledTimes(2);
  }),
);

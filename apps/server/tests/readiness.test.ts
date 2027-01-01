import { assert, it } from "@effect/vitest";
import { Deferred, Effect, Fiber, FiberSet } from "effect";
import { vi } from "vite-plus/test";

import { Readiness } from "@/features/sync/readiness";

it.effect("a client that disconnects doesn't stop the probe that other connections wait for", () =>
  Effect.gen(function* () {
    const runShared = yield* FiberSet.makeRuntime();
    const readiness = new Readiness<never>(runShared);
    const listening = yield* Deferred.make<void>();
    const started = yield* Deferred.make<void>();

    const probe = vi.fn(() =>
      Effect.gen(function* () {
        yield* Deferred.succeed(started, undefined);
        yield* Deferred.await(listening);
      }),
    );
    const wait = readiness.wait(Effect.suspend(probe));

    const first = yield* Effect.forkScoped(wait);
    yield* Deferred.await(started);
    yield* Fiber.interrupt(first);

    const second = yield* Effect.forkScoped(wait);
    yield* Deferred.succeed(listening, undefined);
    yield* Fiber.join(second);
    yield* wait;
    assert.lengthOf(probe.mock.calls, 1);
  }),
);

it.effect("waiting connections follow the replacement probe across a container restart", () =>
  Effect.gen(function* () {
    const runShared = yield* FiberSet.makeRuntime();
    const readiness = new Readiness<never>(runShared);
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
    assert.isUndefined(first.pollUnsafe());

    yield* Deferred.succeed(listening, undefined);
    yield* Fiber.joinAll([first, second]);
    assert.lengthOf(probe.mock.calls, 2);
  }),
);

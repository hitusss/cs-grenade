import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Metric from "effect/Metric";
import * as Option from "effect/Option";
import { expect, test, vi } from "vite-plus/test";

import { Readiness } from "../src/features/sync/readiness.ts";

test("disconnecting a client leaves the shared probe running outside its request context", async () => {
  const readiness = new Readiness<never>();
  const listening = Deferred.makeUnsafe<void>();
  const started = Deferred.makeUnsafe<boolean>();
  const probe = vi.fn(() =>
    Effect.gen(function* () {
      const parent = yield* Effect.option(Effect.currentParentSpan);
      yield* Deferred.succeed(started, Option.isSome(parent));
      yield* Deferred.await(listening);
    }),
  );
  const wait = readiness.wait(probe);
  const first = Effect.runFork(wait.pipe(Effect.withSpan("first.fetch")));
  expect(await Effect.runPromise(Deferred.await(started))).toBe(false);
  await Effect.runPromise(Fiber.interrupt(first));
  const second = Effect.runPromise(wait);
  await Effect.runPromise(Deferred.succeed(listening, undefined));
  await second;
  await Effect.runPromise(wait);
  expect(probe).toHaveBeenCalledTimes(1);
});

test("waiting connections follow the replacement probe across a container restart", async () => {
  const readiness = new Readiness<never>();
  const started = Deferred.makeUnsafe<void>();
  const stopped = Deferred.makeUnsafe<void>();
  const listening = Deferred.makeUnsafe<void>();
  const firstProbe = Deferred.succeed(started, undefined).pipe(
    Effect.andThen(Effect.never),
    Effect.onInterrupt(() => Deferred.succeed(stopped, undefined)),
  );
  const probe = vi.fn(() => Deferred.await(listening)).mockReturnValueOnce(firstProbe);
  const wait = readiness.wait(probe);
  const first = Effect.runFork(wait);
  await Effect.runPromise(Deferred.await(started));
  readiness.reset();
  await Effect.runPromise(Deferred.await(stopped));
  const second = Effect.runFork(wait);
  expect(first.pollUnsafe()).toBeUndefined();
  await Effect.runPromise(Deferred.succeed(listening, undefined));
  await Effect.runPromise(Fiber.joinAll([first, second]));
  expect(probe).toHaveBeenCalledTimes(2);
});

test("a failed probe can retry and a restarted container needs a fresh probe", async () => {
  const readiness = new Readiness<string>();
  const probe = vi.fn(() => Effect.void);
  const registry: Metric.MetricRegistry = new Map();
  const failed = await Effect.runPromiseExit(
    readiness
      .wait(() => Effect.fail("not listening"))
      .pipe(Effect.provideService(Metric.MetricRegistry, registry)),
  );
  const snapshot = await Effect.runPromise(
    Metric.snapshot.pipe(Effect.provideService(Metric.MetricRegistry, registry)),
  );
  expect(snapshot).toContainEqual(
    expect.objectContaining({
      id: "zero.readiness.duration",
      attributes: expect.objectContaining({ outcome: "failure" }),
      state: expect.objectContaining({ count: 1 }),
    }),
  );
  expect(failed._tag).toBe("Failure");
  await Effect.runPromise(readiness.wait(probe));
  readiness.reset();
  await Effect.runPromise(readiness.wait(probe));
  expect(probe).toHaveBeenCalledTimes(2);
});

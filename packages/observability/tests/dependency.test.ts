import { expect, it } from "@effect/vitest";
import { Effect, Fiber, Logger, Metric } from "effect";
import { TestClock } from "effect/testing";

import { makeDependency, observeDependency, slowDependency } from "../src/dependency.ts";

const dependency = makeDependency("test.operation.duration", 500);

const observed = <A, E>(effect: Effect.Effect<A, E>) =>
  Effect.gen(function* () {
    const registry: Metric.MetricRegistry = new Map();
    const messages: Array<unknown> = [];
    const logger = Logger.make(({ message }) => {
      messages.push(Array.isArray(message) ? message[0] : message);
    });
    const fiber = yield* effect.pipe(
      observeDependency(dependency, "Test.operation"),
      Effect.exit,
      Effect.provideService(Metric.MetricRegistry, registry),
      Effect.provide(Logger.layer([logger])),
      Effect.forkScoped,
    );
    yield* TestClock.adjust("1 second");
    yield* Fiber.join(fiber);
    const snapshot = yield* Metric.snapshot.pipe(
      Effect.provideService(Metric.MetricRegistry, registry),
    );
    return { snapshot, messages };
  });

it.effect("times a dependency call by operation and outcome and warns when it is slow", () =>
  Effect.gen(function* () {
    const fast = yield* observed(Effect.void);
    expect(fast.snapshot).toContainEqual(
      expect.objectContaining({
        id: "test.operation.duration",
        attributes: expect.objectContaining({ operation: "Test.operation", outcome: "success" }),
      }),
    );
    expect(fast.messages).toEqual([]);

    const slow = yield* observed(Effect.fail("offline").pipe(Effect.delay("600 millis")));
    expect(slow.snapshot).toContainEqual(
      expect.objectContaining({
        attributes: expect.objectContaining({ outcome: "failure" }),
      }),
    );
    expect(slow.messages).toEqual([slowDependency]);

    const interrupted = yield* observed(Effect.interrupt);
    expect(interrupted.snapshot).toContainEqual(
      expect.objectContaining({
        attributes: expect.objectContaining({ outcome: "interrupted" }),
      }),
    );
  }),
);

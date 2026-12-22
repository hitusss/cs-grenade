import { assert, it } from "@effect/vitest";
import { Array, Data, Effect, Fiber, Logger, Metric } from "effect";
import { TestClock } from "effect/testing";

import { makeDependency, observeDependency, slowDependency } from "../src/dependency.ts";

class Offline extends Data.TaggedError("Offline") {}

const dependency = makeDependency({ metric: "test.operation.duration", slowThresholdMs: 500 });

const observed = <A, E>(effect: Effect.Effect<A, E>) =>
  Effect.gen(function* () {
    const registry: Metric.MetricRegistry = new globalThis.Map();
    const messages: unknown[] = [];
    const logger = Logger.make(({ message }) => {
      messages.push(globalThis.Array.isArray(message) ? message[0] : message);
    });

    const fiber = yield* effect.pipe(
      observeDependency(dependency, { operation: "Test.operation" }),
      Effect.exit,
      Effect.provideService(Metric.MetricRegistry, registry),
      Effect.provide(Logger.layer([logger])),
      Effect.forkScoped,
    );

    yield* TestClock.adjust("1 second");
    yield* Fiber.join(fiber);

    const snapshot = yield* Effect.provideService(Metric.snapshot, Metric.MetricRegistry, registry);

    return { snapshot, messages };
  });

it.effect("times a dependency call by operation and outcome and warns when it is slow", () =>
  Effect.gen(function* () {
    const fast = yield* observed(Effect.void);
    assert.isTrue(
      Array.some(
        fast.snapshot,
        ({ id, attributes }) =>
          id === "test.operation.duration" &&
          attributes?.operation === "Test.operation" &&
          attributes.outcome === "success",
      ),
    );
    assert.deepStrictEqual(fast.messages, []);

    const slow = yield* observed(Effect.delay(Effect.fail(new Offline()), "600 millis"));
    assert.isTrue(Array.some(slow.snapshot, ({ attributes }) => attributes?.outcome === "failure"));
    assert.deepStrictEqual(slow.messages, [slowDependency]);

    const interrupted = yield* observed(Effect.interrupt);
    assert.isTrue(
      Array.some(interrupted.snapshot, ({ attributes }) => attributes?.outcome === "interrupted"),
    );
  }),
);

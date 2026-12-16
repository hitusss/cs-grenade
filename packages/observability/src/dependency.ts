import { Effect, Metric } from "effect";

import { observeExit, outcomeField, outcomeOf } from "./outcome.ts";

export const operationField = "operation";
export const durationMsField = "duration_ms";
export const slowDependency = "Slow dependency operation";

export interface Dependency {
  readonly metric: string;
  readonly histogram: Metric.Histogram<number>;
  readonly slowMs: number;
}

export const durationHistogram = (metric: string): Metric.Histogram<number> =>
  Metric.histogram(metric, {
    attributes: { unit: "s" },
    boundaries: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10, 30, 60],
  });

export const makeDependency = (metric: string, slowMs: number): Dependency => ({
  metric,
  slowMs,
  histogram: durationHistogram(metric),
});

export const database = makeDependency("database.operation.duration", 500);

export const observeDependency =
  (dependency: Dependency, operation: string, slowMs = dependency.slowMs) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    observeExit(effect, (exit, elapsedMs) =>
      Effect.gen(function* () {
        const attributes = { [operationField]: operation, [outcomeField]: outcomeOf(exit) };
        yield* Metric.update(
          Metric.withAttributes(dependency.histogram, attributes),
          elapsedMs / 1000,
        );
        if (elapsedMs < slowMs) return;
        yield* Effect.logWarning(slowDependency).pipe(
          Effect.annotateLogs({ ...attributes, [durationMsField]: elapsedMs }),
        );
      }),
    );

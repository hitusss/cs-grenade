import type { OperationName } from "./operation-name.ts";

import { Cause, Effect, Exit, Metric } from "effect";

import { errorCodeAttributesOf } from "./error-code.ts";
import { observeExit, outcomeField, outcomeOf } from "./outcome.ts";

export const operationField = "operation";
export const durationMsField = "duration_ms";

export const slowDependency =
  "Slow dependency operation. Check the dependency trace for the reported operation.";

export interface Dependency {
  readonly metric: string;
  readonly histogram: Metric.Histogram<number>;
  readonly slowThresholdMs: number;
}

export const durationHistogram = (metric: string): Metric.Histogram<number> =>
  Metric.histogram(metric, {
    attributes: { unit: "s" },
    boundaries: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10, 30, 60],
  });

export const makeDependency = ({
  metric,
  slowThresholdMs,
}: {
  readonly metric: string;
  readonly slowThresholdMs: number;
}): Dependency => ({
  metric,
  slowThresholdMs,
  histogram: durationHistogram(metric),
});

export const database = makeDependency({
  metric: "database.operation.duration",
  slowThresholdMs: 500,
});

export const observeDependency =
  (
    dependency: Dependency,
    {
      operation,
      slowThresholdMs = dependency.slowThresholdMs,
    }: {
      readonly operation: OperationName;
      readonly slowThresholdMs?: number | undefined;
    },
  ) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    observeExit(effect, (exit, elapsedMs) =>
      Effect.gen(function* () {
        const failure = Exit.isFailure(exit) ? errorCodeAttributesOf(Cause.squash(exit.cause)) : {};
        const attributes = {
          [operationField]: operation,
          [outcomeField]: outcomeOf(exit),
          ...failure,
        };
        yield* Effect.annotateCurrentSpan(failure);
        yield* Metric.update(
          Metric.withAttributes(dependency.histogram, attributes),
          elapsedMs / 1000,
        );

        if (elapsedMs < slowThresholdMs) {
          return;
        }

        yield* Effect.annotateLogs(Effect.logWarning(slowDependency), {
          ...attributes,
          [durationMsField]: elapsedMs,
        });
      }),
    );

export const runStatement = <A, E>(
  operation: OperationName,
  { run, onError }: { readonly run: () => Promise<A>; readonly onError: (cause: unknown) => E },
) =>
  Effect.tryPromise({ try: run, catch: onError }).pipe(
    observeDependency(database, { operation }),
    Effect.withSpan(operation),
  );

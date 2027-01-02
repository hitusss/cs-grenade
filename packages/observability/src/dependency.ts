import type { OperationName } from "./operation-name.ts";

import { Cause, Effect, Exit } from "effect";

import { errorCodeAttributesOf } from "./error-code.ts";
import { observeExit, outcomeField, outcomeOf } from "./outcome.ts";

export const dependencyField = "dependency";
export const operationField = "operation";
export const durationMsField = "duration_ms";

export const slowDependency =
  "Slow dependency operation. Check the dependency trace for the reported operation.";

export interface Dependency {
  readonly name: string;
  readonly slowThresholdMillis: number;
}

export const database: Dependency = { name: "database", slowThresholdMillis: 500 };

export const observeDependency =
  (
    dependency: Dependency,
    {
      operation,
      slowThresholdMillis = dependency.slowThresholdMillis,
    }: {
      readonly operation: OperationName;
      readonly slowThresholdMillis?: number | undefined;
    },
  ) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    observeExit(effect, (exit, elapsedMillis) =>
      Effect.gen(function* () {
        const failure = Exit.isFailure(exit) ? errorCodeAttributesOf(Cause.squash(exit.cause)) : {};
        const attributes = {
          [dependencyField]: dependency.name,
          [outcomeField]: outcomeOf(exit),
          ...failure,
        };
        yield* Effect.annotateCurrentSpan(attributes);

        if (elapsedMillis < slowThresholdMillis) {
          return;
        }

        yield* Effect.annotateLogs(Effect.logWarning(slowDependency), {
          ...attributes,
          [operationField]: operation,
          [durationMsField]: elapsedMillis,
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

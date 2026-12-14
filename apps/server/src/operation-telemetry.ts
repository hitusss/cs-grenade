import * as Cause from "effect/Cause";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Metric from "effect/Metric";

import { requestFields } from "@cs-grenade/observability";

import { fields, messages, metrics, operations, zeroMetrics } from "./telemetry-names.ts";

const duration = (name: string) =>
  Metric.histogram(name, {
    attributes: { unit: "s" },
    boundaries: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10, 30, 60],
  });

const database = duration(metrics.databaseDuration);
const media = duration(metrics.mediaDuration);
const sync = duration(metrics.syncDuration);
export const readinessDuration = duration(zeroMetrics.readiness);

const dependencies = {
  [operations.access]: [database, 500],
  [operations.invite]: [database, 500],
  [operations.setup]: [database, 500],
  [operations.record]: [database, 500],
  [operations.find]: [database, 500],
  [operations.forgetUnused]: [database, 500],
  [operations.put]: [media, 5000],
  [operations.get]: [media, 1000],
  [operations.head]: [media, 1000],
  [operations.delete]: [media, 5000],
  [operations.query]: [sync, 1000],
  [operations.mutate]: [sync, 2000],
} as const;

export const observeOperation = (operation: keyof typeof dependencies) => {
  const [histogram, slowMs] = dependencies[operation];
  return <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    Effect.gen(function* () {
      const start = yield* Clock.currentTimeMillis;
      return yield* effect.pipe(
        Effect.onExit((exit) =>
          Effect.gen(function* () {
            const elapsed = (yield* Clock.currentTimeMillis) - start;
            const outcome = Exit.isSuccess(exit)
              ? histogram === sync
                ? "completed"
                : "success"
              : Cause.hasInterruptsOnly(exit.cause)
                ? "interrupted"
                : "failure";
            const attributes = { [fields.operation]: operation, [fields.outcome]: outcome };
            yield* Metric.update(Metric.withAttributes(histogram, attributes), elapsed / 1000);
            if (elapsed >= slowMs) {
              yield* Effect.logWarning(messages.slowOperation).pipe(
                Effect.annotateLogs({ ...attributes, [requestFields.durationMs]: elapsed }),
              );
            }
          }),
        ),
      );
    });
};

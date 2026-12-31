import { Cause, Effect, Exit, Layer, Match, Metric, Option, pipe, Record } from "effect";

import { Database } from "@cs-grenade/db";
import { requestFields } from "@cs-grenade/observability";
import { outcomeField, outcomeOf } from "@cs-grenade/observability/outcome";

import { telemetry } from "@/observability";
import { cleanUpUnusedMedia } from "./clean-up.ts";
import { MediaRecords } from "./media-records.ts";
import { isTransientMediaStoreError } from "./media-store.ts";
import { messages, metrics, operations } from "./telemetry-names.ts";

const cleanupRuns = Metric.counter(metrics.cleanupRuns, { incremental: true });

const recordsFailureMessages: globalThis.Record<string, string> = {
  [operations.pendingDeletions]: messages.pendingDeletionsFailed,
  [operations.forgetUnused]: messages.forgetUnusedFailed,
  [operations.acknowledgeDeletion]: messages.acknowledgmentFailed,
};

export const scheduledCleanup = cleanUpUnusedMedia().pipe(
  Effect.provide(Layer.provide(MediaRecords.layer, Database.layer)),
  Effect.onExit((exit) =>
    Effect.gen(function* () {
      const runs = Metric.withAttributes(cleanupRuns, { [outcomeField]: outcomeOf(exit) });
      yield* Metric.update(runs, 1);

      if (Exit.isFailure(exit)) {
        const errorType = telemetry.errorType(exit.cause);
        const message = pipe(
          exit.cause,
          Cause.findErrorOption,
          Option.match({
            onNone: () =>
              Cause.hasInterruptsOnly(exit.cause)
                ? messages.cleanupInterrupted
                : messages.cleanupFailed,
            onSome: Match.valueTags({
              ConfigError: () => messages.cleanupConfigurationFailed,
              MediaRecordsError: ({ operation }) =>
                Option.getOrElse(
                  Record.get(recordsFailureMessages, operation),
                  () => messages.cleanupRecordsFailed,
                ),
              MediaStoreError: (error) =>
                isTransientMediaStoreError(error)
                  ? messages.deletionRetriesExhausted
                  : messages.deletionFailed,
            }),
          }),
        );
        yield* Effect.annotateLogs(Effect.logError(message), {
          [requestFields.errorType]: errorType,
        });
      }
    }),
  ),
  Effect.withSpan(operations.scheduledCleanup, { kind: "consumer" }),
);

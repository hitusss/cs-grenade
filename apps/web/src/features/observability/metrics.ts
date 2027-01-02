import type { SyncPhase } from "@cs-grenade/contracts/observability";
import type { Outcome } from "@cs-grenade/observability/outcome";
import type { RateLimiterUnavailable } from "@cs-grenade/utils";

import { Array, Effect, Metric, Record } from "effect";

import { BrowserEvent } from "@cs-grenade/contracts/observability";
import { crashFields } from "@cs-grenade/observability/crash";
import { outcomeField } from "@cs-grenade/observability/outcome";
import {
  failureAttributesOf,
  requestFields,
  workerTelemetry,
} from "@cs-grenade/observability/policy";
import { rateLimitErrors } from "@cs-grenade/utils";

import { browser } from "./telemetry-names";

const { metrics, fields, messages } = browser;

export const telemetry = workerTelemetry("browser", {
  metrics: Record.values(metrics),
  fields: Record.values(fields),
  messages: Record.values(messages),
  errors: rateLimitErrors,
});

const seconds = (name: string, boundaries: number[]) =>
  Metric.histogram(name, { attributes: { unit: "s" }, boundaries });

const timings = {
  LCP: seconds(metrics.LCP, [0.25, 0.5, 1, 1.5, 2, 2.5, 3, 4, 5, 10, 30]),
  INP: seconds(metrics.INP, [0.016, 0.05, 0.1, 0.2, 0.3, 0.5, 1, 2, 5]),
};

const sync = seconds(metrics.sync, [0.1, 0.25, 0.5, 1, 2, 5, 10, 30, 60, 300]);
const media = seconds(metrics.media, [0.016, 0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10, 30, 60]);

const layout = Metric.histogram(metrics.CLS, {
  boundaries: [0, 0.01, 0.05, 0.1, 0.15, 0.25, 0.5, 1, 2, 5],
});

const conversion = seconds(
  metrics.conversion,
  [0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10, 30, 60, 120, 300, 600],
);

const exceptions = Metric.counter(metrics.exceptions, { incremental: true });
const mutationFailures = Metric.counter(metrics.mutationFailures, { incremental: true });
const uploadFailures = Metric.counter(metrics.uploadFailures, { incremental: true });
const mediaFailures = Metric.counter(metrics.mediaFailures, { incremental: true });
const conversionFailures = Metric.counter(metrics.conversionFailures, { incremental: true });
const refusedReports = Metric.counter(metrics.refusedReports, { incremental: true });

export type ReportRefusal =
  | "RateLimited"
  | "ContentTypeNotAllowed"
  | "ReportTooLarge"
  | "ReportUnreadable"
  | "ReportInvalid";

export const recordRefusedReports = (reason: ReportRefusal, count: number) =>
  Metric.update(
    Metric.withAttributes(refusedReports, { [requestFields.errorType]: reason }),
    count,
  );

export const recordLimiterFailure = (failure: RateLimiterUnavailable) =>
  Effect.annotateLogs(Effect.logError(messages.limiterUnavailable), failureAttributesOf(failure));

const recordSyncWait = (
  outcome: Outcome,
  { phase, durationMillis }: { readonly phase: SyncPhase; readonly durationMillis: number },
) =>
  Metric.update(
    Metric.withAttributes(sync, { [fields.syncPhase]: phase, [outcomeField]: outcome }),
    durationMillis / 1000,
  );

export const record = (event: BrowserEvent) =>
  BrowserEvent.match(event, {
    LCP: ({ page, value }) =>
      Metric.update(Metric.withAttributes(timings.LCP, { [fields.page]: page }), value / 1000),
    INP: ({ page, value }) =>
      Metric.update(Metric.withAttributes(timings.INP, { [fields.page]: page }), value / 1000),
    CLS: ({ page, value }) =>
      Metric.update(Metric.withAttributes(layout, { [fields.page]: page }), value),
    sync: (wait) => recordSyncWait("success", wait),
    syncAbandoned: (wait) => recordSyncWait("interrupted", wait),
    media: ({ initiator, durationMillis }) =>
      Metric.update(
        Metric.withAttributes(media, { [fields.mediaInitiator]: initiator }),
        durationMillis / 1000,
      ),
    mediaFailure: ({ initiator }) =>
      Metric.update(
        Metric.withAttributes(mediaFailures, { [fields.mediaInitiator]: initiator }),
        1,
      ),
    conversion: ({ format, durationMillis }) =>
      Metric.update(
        Metric.withAttributes(conversion, { [fields.conversionFormat]: format }),
        durationMillis / 1000,
      ),
    conversionFailure: ({ format, reason }) =>
      Metric.update(
        Metric.withAttributes(conversionFailures, {
          [fields.conversionFormat]: format,
          [requestFields.errorType]: reason,
        }),
        1,
      ),
    uploadFailure: ({ kind, reason }) =>
      Metric.update(
        Metric.withAttributes(uploadFailures, {
          [fields.mediaKind]: kind,
          [requestFields.errorType]: reason,
        }),
        1,
      ),
    mutation: ({ reason, phase }) =>
      Metric.update(
        Metric.withAttributes(mutationFailures, {
          [requestFields.errorType]: reason,
          [fields.mutationPhase]: phase,
        }),
        1,
      ),
    exception: ({ kind, name, page, frames }) =>
      Effect.gen(function* () {
        const attributes = {
          [fields.exceptionSource]: kind,
          [requestFields.errorType]: name,
          [fields.page]: page,
        };
        yield* Metric.update(Metric.withAttributes(exceptions, attributes), 1);
        yield* Effect.annotateLogs(Effect.logError(messages[kind]), {
          ...attributes,
          ...(Array.isReadonlyArrayNonEmpty(frames)
            ? { [crashFields.frames]: Array.join(frames, "\n") }
            : {}),
        });
      }),
  });

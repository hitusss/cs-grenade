import { Effect, Metric, Record } from "effect";

import { BrowserEvent } from "@cs-grenade/contracts/observability";
import { requestFields, workerTelemetry } from "@cs-grenade/observability";
import { outcomeField } from "@cs-grenade/observability/outcome";

import { browser } from "@/telemetry-names";

const { metrics, fields, messages } = browser;

export const telemetry = workerTelemetry("browser", {
  metrics: Record.values(metrics),
  fields: Record.values(fields),
  messages: Record.values(messages),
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
const connections = Metric.counter(metrics.connection, { incremental: true });

export const record = (event: BrowserEvent) =>
  BrowserEvent.match(event, {
    LCP: ({ value }) => Metric.update(timings.LCP, value / 1000),
    INP: ({ value }) => Metric.update(timings.INP, value / 1000),
    CLS: ({ value }) => Metric.update(layout, value),
    sync: ({ phase, durationMs }) =>
      Metric.update(Metric.withAttributes(sync, { [fields.syncPhase]: phase }), durationMs / 1000),
    media: ({ initiator, delivery, durationMs }) =>
      Metric.update(
        Metric.withAttributes(media, {
          [fields.mediaInitiator]: initiator,
          [fields.mediaDelivery]: delivery,
        }),
        durationMs / 1000,
      ),
    conversion: ({ format, outcome, durationMs }) =>
      Metric.update(
        Metric.withAttributes(conversion, {
          [fields.conversionFormat]: format,
          [outcomeField]: outcome,
        }),
        durationMs / 1000,
      ),
    connection: ({ state }) =>
      Metric.update(Metric.withAttributes(connections, { [fields.connectionState]: state }), 1),
    mutation: ({ error }) =>
      Metric.update(
        Metric.withAttributes(mutationFailures, { [requestFields.errorType]: error }),
        1,
      ),
    exception: ({ kind }) =>
      Effect.gen(function* () {
        const attributes = { [fields.exceptionSource]: kind };
        yield* Metric.update(Metric.withAttributes(exceptions, attributes), 1);
        yield* Effect.annotateLogs(Effect.logError(messages[kind]), attributes);
      }),
  });

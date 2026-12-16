import type { BrowserEvent } from "@cs-grenade/contracts/observability";

import { Effect, Metric } from "effect";

import { requestFields, workerTelemetry } from "@cs-grenade/observability";
import { outcomeField } from "@cs-grenade/observability/outcome";

import { browser } from "@/telemetry-names";

const { metrics, fields, messages } = browser;

export const telemetry = workerTelemetry("browser", {
  metrics: Object.values(metrics),
  fields: Object.values(fields),
  messages: Object.values(messages),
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

export const record = Effect.fnUntraced(function* (event: BrowserEvent) {
  switch (event.type) {
    case "LCP":
    case "INP":
      return yield* Metric.update(timings[event.type], event.value / 1000);
    case "CLS":
      return yield* Metric.update(layout, event.value);
    case "sync":
      return yield* Metric.update(
        Metric.withAttributes(sync, { [fields.syncPhase]: event.phase }),
        event.durationMs / 1000,
      );
    case "media":
      return yield* Metric.update(
        Metric.withAttributes(media, {
          [fields.mediaInitiator]: event.initiator,
          [fields.mediaDelivery]: event.delivery,
        }),
        event.durationMs / 1000,
      );
    case "conversion":
      return yield* Metric.update(
        Metric.withAttributes(conversion, {
          [fields.conversionFormat]: event.format,
          [outcomeField]: event.outcome,
        }),
        event.durationMs / 1000,
      );
    case "connection":
      return yield* Metric.update(
        Metric.withAttributes(connections, { [fields.connectionState]: event.state }),
        1,
      );
    case "mutation":
      return yield* Metric.update(
        Metric.withAttributes(mutationFailures, { [requestFields.errorType]: event.error }),
        1,
      );
    case "exception": {
      const attributes = { [fields.exceptionSource]: event.kind };
      yield* Metric.update(Metric.withAttributes(exceptions, attributes), 1);
      return yield* Effect.logError(messages.exception).pipe(Effect.annotateLogs(attributes));
    }
  }
});

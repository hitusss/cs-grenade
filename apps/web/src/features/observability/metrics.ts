import type { BrowserEvent } from "@cs-grenade/contracts/observability";

import { Effect, Metric } from "effect";

import { workerTelemetry } from "@cs-grenade/observability";

const names = {
  LCP: "browser.lcp",
  INP: "browser.inp",
  CLS: "browser.cls",
  exceptions: "browser.exceptions",
  connection: "browser.zero.connection.states",
  conversion: "browser.media.conversion.duration",
  sync: "browser.zero.connect.duration",
  media: "browser.media.resource.duration",
} as const;
const exceptionMessage = "Browser exception";
export const telemetry = workerTelemetry("browser", {
  metrics: Object.values(names),
  fields: ["format", "outcome", "connection.state", "phase", "initiator", "delivery"],
  messages: [exceptionMessage],
});
const seconds = (name: string, boundaries: number[]) =>
  Metric.histogram(name, { attributes: { unit: "s" }, boundaries });
const timings = {
  LCP: seconds(names.LCP, [0.25, 0.5, 1, 1.5, 2, 2.5, 3, 4, 5, 10, 30]),
  INP: seconds(names.INP, [0.016, 0.05, 0.1, 0.2, 0.3, 0.5, 1, 2, 5]),
};
const sync = seconds(names.sync, [0.1, 0.25, 0.5, 1, 2, 5, 10, 30, 60, 300]);
const media = seconds(names.media, [0.016, 0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10, 30, 60]);
const layout = Metric.histogram(names.CLS, {
  boundaries: [0, 0.01, 0.05, 0.1, 0.15, 0.25, 0.5, 1, 2, 5],
});
const conversion = seconds(
  names.conversion,
  [0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10, 30, 60, 120, 300, 600],
);
const exceptions = Metric.counter(names.exceptions, { incremental: true });
const connections = Metric.counter(names.connection, { incremental: true });

export const record = Effect.fnUntraced(function* (event: BrowserEvent) {
  switch (event.type) {
    case "LCP":
    case "INP":
      return yield* Metric.update(timings[event.type], event.value / 1000);
    case "CLS":
      return yield* Metric.update(layout, event.value);
    case "sync":
      return yield* Metric.update(
        Metric.withAttributes(sync, { phase: event.phase }),
        event.durationMs / 1000,
      );
    case "media":
      return yield* Metric.update(
        Metric.withAttributes(media, { initiator: event.initiator, delivery: event.delivery }),
        event.durationMs / 1000,
      );
    case "conversion":
      return yield* Metric.update(
        Metric.withAttributes(conversion, { format: event.format, outcome: event.outcome }),
        event.durationMs / 1000,
      );
    case "connection":
      return yield* Metric.update(
        Metric.withAttributes(connections, { "connection.state": event.state }),
        1,
      );
    case "exception": {
      const attributes = { "error.type": event.kind };
      yield* Metric.update(Metric.withAttributes(exceptions, attributes), 1);
      return yield* Effect.logError(exceptionMessage).pipe(Effect.annotateLogs(attributes));
    }
  }
});

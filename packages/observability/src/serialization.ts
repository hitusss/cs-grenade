import { Effect, Layer } from "effect";
import { OtlpSerialization } from "effect/observability";

import { requestFields, type WorkerTelemetry } from "./policy.ts";

// Effect's default OTLP records include exception messages, stacks and log arguments.
export const safeSerialization = ({
  fields,
  operations,
  metrics,
  expected,
  message,
}: WorkerTelemetry) =>
  Layer.effect(
    OtlpSerialization.OtlpSerialization,
    Effect.gen(function* () {
      const encode = yield* OtlpSerialization.OtlpSerialization;
      return OtlpSerialization.OtlpSerialization.of({
        traces: (data) => {
          for (const resource of data.resourceSpans) {
            for (const scope of resource.scopeSpans) {
              for (const [index, span] of scope.spans.entries()) {
                const status = span.attributes.find(({ key }) => key === requestFields.status)
                  ?.value.intValue;
                const exception = span.events
                  .find(({ name }) => name === "exception")
                  ?.attributes.find(({ key }) => key === "exception.type")?.value.stringValue;
                const failed =
                  Number(status) >= 500 ||
                  (span.status.code === 2 && !expected.has(exception ?? ""));
                scope.spans[index] = {
                  ...span,
                  name: operations.has(span.name) ? span.name : "internal",
                  attributes: span.attributes.filter(({ key }) => fields.has(key)),
                  events: [],
                  links: [],
                  status: { code: failed ? 2 : 0 },
                };
              }
            }
          }
          return encode.traces(data);
        },
        logs: (data) => {
          for (const resource of data.resourceLogs) {
            for (const scope of resource.scopeLogs) {
              for (const record of scope.logRecords ?? []) {
                record.attributes = record.attributes.filter(({ key }) => fields.has(key));
                record.body = { stringValue: message(record.body?.stringValue) };
              }
            }
          }
          return encode.logs(data);
        },
        metrics: (data) => {
          for (const resource of data.resourceMetrics) {
            for (const scope of resource.scopeMetrics) {
              scope.metrics = scope.metrics.filter(({ name }) => metrics.has(name));
              for (const metric of scope.metrics) {
                for (const point of metric.histogram?.dataPoints ?? metric.sum?.dataPoints ?? []) {
                  point.attributes = point.attributes?.filter(({ key }) => fields.has(key)) ?? [];
                }
              }
            }
          }
          return encode.metrics(data);
        },
      });
    }),
  ).pipe(Layer.provide(OtlpSerialization.layerProtobuf));

import * as ConfigProvider from "effect/ConfigProvider";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as Layer from "effect/Layer";
import * as Logger from "effect/Logger";
import * as Metric from "effect/Metric";
import * as OtlpLogger from "effect/observability/OtlpLogger";
import * as OtlpMetrics from "effect/observability/OtlpMetrics";
import * as OtlpSerialization from "effect/observability/OtlpSerialization";
import * as OtlpTracer from "effect/observability/OtlpTracer";

import { requestFields, type WorkerTelemetry } from "./policy.ts";

interface Dataset {
  name: string;
  url: string;
}

export interface TelemetryBindings {
  AXIOM?: {
    stage: string;
    traceRatio: number;
    logs: Dataset;
    traces: Dataset;
    metrics: Dataset;
  };
  AXIOM_INGEST_TOKEN?: string;
}

// Effect's default OTLP records include exception messages, stacks and log arguments.
const safeSerialization = ({ fields, operations, metrics, expected, message }: WorkerTelemetry) =>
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

export const exporters = (
  telemetry: WorkerTelemetry,
  config: NonNullable<TelemetryBindings["AXIOM"]>,
  token: string,
) => {
  let reportedDrop = false;
  const options = ({ url, name }: Dataset, header = "X-Axiom-Dataset") => ({
    url,
    resource: {
      serviceName: telemetry.service,
      attributes: { "deployment.environment.name": config.stage },
    },
    headers: { authorization: `Bearer ${token}`, [header]: name },
    exportInterval: Duration.infinity,
    shutdownTimeout: Duration.seconds(2),
    maxQueueSize: 128,
    onDrop: () => {
      if (!reportedDrop) console.warn("Axiom export queue full");
      reportedDrop = true;
    },
  });
  return Layer.mergeAll(
    OtlpTracer.layer({ ...options(config.traces), sampler: { ratio: config.traceRatio } }),
    OtlpLogger.layer({ ...options(config.logs), mergeWithExisting: false }),
    OtlpMetrics.layer({
      ...options(config.metrics, "X-Axiom-Metrics-Dataset"),
      temporality: "delta",
    }),
  ).pipe(
    Layer.provideMerge(Layer.sync(Metric.MetricRegistry, () => new Map())),
    Layer.provide([
      safeSerialization(telemetry),
      FetchHttpClient.layer.pipe(
        Layer.provide(Layer.succeed(FetchHttpClient.RequestInit, { redirect: "manual" })),
      ),
      ConfigProvider.layer(ConfigProvider.fromUnknown({})),
      Logger.layer([Logger.make(() => console.warn("Axiom export failed"))]),
    ]),
  );
};

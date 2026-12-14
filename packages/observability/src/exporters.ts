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
import * as References from "effect/References";

import { requestFields, type WorkerTelemetry } from "./policy.ts";

interface Dataset {
  name: string;
  url: string;
}

export interface TelemetryBindings {
  CF_VERSION_METADATA?: { id: string };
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

type Signal = "logs" | "metrics" | "traces" | "unknown";

export const reportExportIssue = (
  env: TelemetryBindings,
  telemetry: WorkerTelemetry,
  signal: Signal,
  issue: "initialization" | "queue_full" | "export_failed" | "missing_token",
) => {
  console.warn({
    message: "Axiom export issue",
    stage: env.AXIOM?.stage,
    service: telemetry.service,
    signal,
    issue,
  });
};

export const exporters = (
  telemetry: WorkerTelemetry,
  config: NonNullable<TelemetryBindings["AXIOM"]>,
  token: string,
  env: TelemetryBindings,
) => {
  const reportedDrops = new Set<Signal>();
  const options = (signal: "logs" | "traces" | "metrics") => {
    const { url, name } = config[signal];
    const header = signal === "metrics" ? "X-Axiom-Metrics-Dataset" : "X-Axiom-Dataset";
    return {
      url,
      resource: {
        serviceName: telemetry.service,
        serviceVersion: env.CF_VERSION_METADATA?.id,
        attributes: { "deployment.environment.name": config.stage, "cloud.provider": "cloudflare" },
      },
      headers: { authorization: `Bearer ${token}`, [header]: name },
      exportInterval: Duration.infinity,
      shutdownTimeout: Duration.seconds(2),
      maxQueueSize: 128,
      onDrop: () => {
        if (reportedDrops.has(signal)) return;
        reportedDrops.add(signal);
        reportExportIssue(env, telemetry, signal, "queue_full");
      },
    };
  };
  return Layer.mergeAll(
    OtlpTracer.layer({ ...options("traces"), sampler: { ratio: config.traceRatio } }),
    OtlpLogger.layer({ ...options("logs"), mergeWithExisting: false }),
    OtlpMetrics.layer({
      ...options("metrics"),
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
      Logger.layer([
        Logger.make(({ fiber }) => {
          const source = fiber.getRef(References.CurrentLogAnnotations).module;
          const signal =
            source === "OtlpMetrics"
              ? "metrics"
              : source === "OtlpLogger"
                ? "logs"
                : source === "OtlpTracer"
                  ? "traces"
                  : "unknown";
          reportExportIssue(env, telemetry, signal, "export_failed");
        }),
      ]),
    ]),
  );
};

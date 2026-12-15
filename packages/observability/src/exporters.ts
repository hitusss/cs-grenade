import type * as HttpClient from "effect/http/HttpClient";

import * as Config from "effect/Config";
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
import * as Redacted from "effect/Redacted";
import * as References from "effect/References";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";

import { requestFields, type WorkerTelemetry } from "./policy.ts";

const Dataset = Schema.Struct({ name: Schema.NonEmptyString, url: Schema.URLFromString });
const Axiom = Schema.Struct({
  stage: Schema.NonEmptyString,
  traceRatio: Schema.Finite.check(Schema.isBetween({ minimum: 0, maximum: 1 })),
  logs: Dataset,
  traces: Dataset,
  metrics: Dataset,
});
const Settings = Schema.Struct({
  CF_VERSION_METADATA: Schema.optionalKey(Schema.Struct({ id: Schema.String })),
  AXIOM: Schema.optionalKey(Axiom),
  AXIOM_INGEST_TOKEN: Schema.optionalKey(Schema.RedactedFromValue(Schema.String)),
});
export interface TelemetryBindings extends Schema.Codec.Encoded<typeof Settings> {}
const settings = Config.schema(Settings);
const keys = Struct.keys(Settings.fields);
export const telemetryConfig = (env: TelemetryBindings) =>
  settings.parse(ConfigProvider.fromUnknown(Struct.pick(env, keys)));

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
  stage: string | undefined,
  telemetry: WorkerTelemetry,
  signal: Signal,
  issue: "initialization" | "queue_full" | "export_failed" | "missing_token",
) => {
  console.warn({
    message: "Axiom export issue",
    stage,
    service: telemetry.service,
    signal,
    issue,
  });
};

export const exporters = (
  telemetry: WorkerTelemetry,
  config: typeof Axiom.Type,
  token: Redacted.Redacted<string>,
  version: string | undefined,
  transport: Layer.Layer<HttpClient.HttpClient>,
) => {
  const reportedDrops = new Set<Signal>();
  const options = (signal: "logs" | "traces" | "metrics") => {
    const { url, name } = config[signal];
    const header = signal === "metrics" ? "X-Axiom-Metrics-Dataset" : "X-Axiom-Dataset";
    return {
      url: url.href,
      resource: {
        serviceName: telemetry.service,
        serviceVersion: version,
        attributes: { "deployment.environment.name": config.stage, "cloud.provider": "cloudflare" },
      },
      headers: { authorization: `Bearer ${Redacted.value(token)}`, [header]: name },
      exportInterval: Duration.infinity,
      shutdownTimeout: Duration.seconds(2),
      maxQueueSize: 128,
      onDrop: () => {
        if (reportedDrops.has(signal)) return;
        reportedDrops.add(signal);
        reportExportIssue(config.stage, telemetry, signal, "queue_full");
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
      transport.pipe(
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
          reportExportIssue(config.stage, telemetry, signal, "export_failed");
        }),
      ]),
    ]),
  );
};

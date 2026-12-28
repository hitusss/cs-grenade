import type { Axiom } from "./config.ts";
import type { WorkerTelemetry } from "./policy.ts";

import {
  ConfigProvider,
  Duration,
  Layer,
  Logger,
  Match,
  Metric,
  Option,
  Redacted,
  References,
} from "effect";
import { FetchHttpClient, type HttpClient } from "effect/http";
import { OtlpLogger, OtlpMetrics, OtlpTracer } from "effect/observability";

import { safeSerialization } from "./serialization.ts";

type Signal = "logs" | "metrics" | "traces" | "unknown";

const issueMessages = {
  initialization:
    "Axiom export could not start. Check the Worker’s Axiom dataset URLs and trace ratio.",
  queue_full:
    "Axiom dropped telemetry because the queue is full. Check the Worker’s telemetry volume.",
  export_failed: "Axiom export failed. Check the dataset URL and the ingest token’s permissions.",
  missing_token: "Axiom export requires an ingest token. Set AXIOM_INGEST_TOKEN on the Worker.",
};

const signalFor = Match.type<unknown>().pipe(
  Match.withReturnType<Signal>(),
  Match.when("OtlpMetrics", () => "metrics"),
  Match.when("OtlpLogger", () => "logs"),
  Match.when("OtlpTracer", () => "traces"),
  Match.orElse(() => "unknown"),
);

export const reportExportIssue = (
  telemetry: WorkerTelemetry,
  {
    stage,
    signal,
    issue,
  }: {
    readonly stage: Option.Option<string>;
    readonly signal: Signal;
    readonly issue: keyof typeof issueMessages;
  },
) => {
  console.warn({
    message: issueMessages[issue],
    stage: Option.getOrUndefined(stage),
    service: telemetry.service,
    signal,
    issue,
  });
};

export const exporters = (
  telemetry: WorkerTelemetry,
  {
    config,
    token,
    version,
    instanceId,
    transport,
  }: {
    readonly config: Axiom;
    readonly token: Redacted.Redacted<string>;
    readonly version: Option.Option<string>;
    readonly instanceId: string;
    readonly transport: Layer.Layer<HttpClient.HttpClient>;
  },
) => {
  const stage = Option.some(config.stage);
  const reportedDrops = new globalThis.Set<Signal>();

  const resource = {
    serviceName: telemetry.service,
    serviceVersion: Option.getOrUndefined(version),
    attributes: { "deployment.environment.name": config.stage, "cloud.provider": "cloudflare" },
  };

  const options = (signal: "logs" | "traces" | "metrics") => {
    const { url, name } = config[signal];
    const header = signal === "metrics" ? "X-Axiom-Metrics-Dataset" : "X-Axiom-Dataset";

    return {
      url: url.href,
      resource,
      headers: { authorization: `Bearer ${Redacted.value(token)}`, [header]: name },
      exportInterval: Duration.infinity,
      shutdownTimeout: Duration.seconds(2),
      maxQueueSize: 128,
      onDrop: () => {
        if (reportedDrops.has(signal)) {
          return;
        }

        reportedDrops.add(signal);
        reportExportIssue(telemetry, { stage, signal, issue: "queue_full" });
      },
    };
  };

  return Layer.mergeAll(
    OtlpTracer.layer({ ...options("traces"), sampler: { ratio: config.traceRatio } }),
    OtlpLogger.layer({ ...options("logs"), mergeWithExisting: false }),
    OtlpMetrics.layer({
      ...options("metrics"),
      // Axiom rounds metric times to the second, so exports that share a series overwrite each other.
      // https://axiom.co/docs/query-data/metrics
      resource: {
        ...resource,
        attributes: { ...resource.attributes, "service.instance.id": instanceId },
      },
      temporality: "delta",
    }),
  ).pipe(
    Layer.provideMerge(Layer.sync(Metric.MetricRegistry, () => new globalThis.Map())),
    Layer.provide([
      safeSerialization(telemetry),
      Layer.provide(transport, Layer.succeed(FetchHttpClient.RequestInit, { redirect: "manual" })),
      ConfigProvider.layer(ConfigProvider.fromUnknown({})),
      Logger.layer([
        Logger.make(({ fiber }) => {
          const source = fiber.getRef(References.CurrentLogAnnotations).module;
          reportExportIssue(telemetry, {
            stage,
            signal: signalFor(source),
            issue: "export_failed",
          });
        }),
      ]),
    ]),
  );
};

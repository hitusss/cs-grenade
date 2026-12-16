import type { Axiom } from "./config.ts";
import type { WorkerTelemetry } from "./policy.ts";

import { ConfigProvider, Duration, Layer, Logger, Metric, Redacted, References } from "effect";
import { FetchHttpClient, type HttpClient } from "effect/http";
import { OtlpLogger, OtlpMetrics, OtlpTracer } from "effect/observability";

import { safeSerialization } from "./serialization.ts";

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
  config: Axiom,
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

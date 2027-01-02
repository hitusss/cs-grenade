import type { Axiom } from "./config.ts";
import type { WorkerTelemetry } from "./policy.ts";

import {
  Cause,
  ConfigProvider,
  Duration,
  Effect,
  Layer,
  Logger,
  Match,
  Metric,
  Option,
  Redacted,
  References,
} from "effect";
import { FetchHttpClient, HttpClient, HttpClientError, HttpClientResponse } from "effect/http";
import { OtlpLogger, OtlpMetrics, OtlpTracer } from "effect/observability";

import { safeSerialization } from "./serialization.ts";

type Signal = "logs" | "metrics" | "traces" | "unknown";

export const exportDeadline = Duration.seconds(10);

const issueMessages = {
  initialization:
    "Axiom export could not start. Check the Worker's Axiom dataset URLs and trace ratio.",
  queue_full:
    "Axiom dropped telemetry because the queue is full. Check the Worker's telemetry volume.",
  export_failed:
    "Axiom export failed. Check the dataset URL, the ingest token's permissions and Axiom's status.",
  export_timed_out: `Axiom dropped telemetry because the export didn't finish within ${Duration.toSeconds(exportDeadline)} seconds. Check Axiom's status.`,
  missing_token: "Axiom export requires an ingest token. Set AXIOM_INGEST_TOKEN on the Worker.",
};

const signalOf = Match.type<unknown>().pipe(
  Match.withReturnType<Signal>(),
  Match.when("OtlpMetrics", () => "metrics"),
  Match.when("OtlpLogger", () => "logs"),
  Match.when("OtlpTracer", () => "traces"),
  Match.orElse(() => "unknown"),
);

const responseStatusOf = (cause: Cause.Cause<unknown>) =>
  Option.gen(function* () {
    const error = Cause.squash(cause);
    const failure = yield* Option.liftPredicate(error, HttpClientError.isHttpClientError);
    const response = yield* Option.fromNullishOr(failure.response);

    return response.status;
  });

export const reportExportIssue = (
  telemetry: WorkerTelemetry,
  {
    stage,
    signal,
    issue,
    status = Option.none(),
  }: {
    readonly stage: Option.Option<string>;
    readonly signal: Signal;
    readonly issue: keyof typeof issueMessages;
    readonly status?: Option.Option<number>;
  },
) => {
  console.warn({
    message: issueMessages[issue],
    stage: Option.getOrUndefined(stage),
    service: telemetry.service,
    signal,
    issue,
    ...Option.match(status, { onNone: () => ({}), onSome: (code) => ({ status: code }) }),
  });
};

const withoutEmptyExports = Layer.effect(
  HttpClient.HttpClient,
  Effect.map(
    HttpClient.HttpClient,
    HttpClient.transform((send, request) =>
      request.body._tag === "Empty"
        ? Effect.succeed(HttpClientResponse.fromWeb(request, new Response(null)))
        : send,
    ),
  ),
);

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
      shutdownTimeout: Duration.sum(exportDeadline, Duration.seconds(1)),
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
      // Axiom truncates metric times to the second, so exports that share a series overwrite each other.
      // https://axiom.co/docs/query-data/metrics#data-model-optimizations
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
      withoutEmptyExports.pipe(
        Layer.provide(transport),
        Layer.provide(Layer.succeed(FetchHttpClient.RequestInit, { redirect: "manual" })),
      ),
      ConfigProvider.layer(ConfigProvider.fromUnknown({})),
      Logger.layer([
        Logger.make(({ fiber, cause }) => {
          const source = fiber.getRef(References.CurrentLogAnnotations).module;
          reportExportIssue(telemetry, {
            stage,
            signal: signalOf(source),
            issue: "export_failed",
            status: responseStatusOf(cause),
          });
        }),
      ]),
    ]),
  );
};

import { Array, Duration, Effect, Option, pipe, Record, Redacted } from "effect";

import { telemetrySettings } from "@cs-grenade/observability";

const exportInterval = Duration.minutes(1);

// OpenTelemetry percent-decodes the values of its key=value lists.
// https://opentelemetry.io/docs/specs/otel/resource/sdk/#specifying-resource-information-via-an-environment-variable
const keyValueList = (values: Readonly<globalThis.Record<string, string>>) =>
  pipe(
    Record.toEntries(values),
    Array.map(([key, value]) => `${key}=${encodeURIComponent(value)}`),
    Array.join(","),
  );

const readableSettings = telemetrySettings.pipe(
  Effect.asSome,
  Effect.catchTag("ConfigError", () => Effect.succeedNone),
  Effect.catchDefect(() => Effect.succeedNone),
);

// Zero exports ZERO_SERVER_VERSION as its service.version: @rocicorp/zero/out/zero-cache/src/server/otel-start.js.
export const deployedVersionEnv = Effect.gen(function* () {
  const settings = yield* readableSettings;
  const version = Option.flatMap(settings, ({ CF_VERSION_METADATA: deployed }) =>
    Option.fromNullishOr(deployed),
  );

  return Option.match(version, {
    onNone: () => ({}),
    onSome: ({ id }) => ({ ZERO_SERVER_VERSION: id }),
  });
});

export const zeroTelemetryEnv = Effect.gen(function* () {
  const settings = yield* readableSettings;
  if (Option.isNone(settings)) {
    return {};
  }

  const { AXIOM: axiom, AXIOM_INGEST_TOKEN: token } = settings.value;
  if (!axiom || !token || Redacted.value(token) === "") {
    return {};
  }

  return {
    OTEL_SERVICE_NAME: "zero-cache-container",
    OTEL_RESOURCE_ATTRIBUTES: keyValueList({
      "deployment.environment.name": axiom.stage,
      "cloud.provider": "cloudflare",
    }),
    OTEL_NODE_RESOURCE_DETECTORS: "env",
    // Zero can't apply our telemetry allowlist to the logs and traces it exports:
    // @rocicorp/zero/out/zero-cache/src/server/otel-start.js
    OTEL_LOGS_EXPORTER: "none",
    OTEL_TRACES_EXPORTER: "none",
    OTEL_METRICS_EXPORTER: "otlp",
    OTEL_EXPORTER_OTLP_METRICS_ENDPOINT: axiom.metrics.url.href,
    OTEL_EXPORTER_OTLP_METRICS_PROTOCOL: "http/protobuf",
    OTEL_EXPORTER_OTLP_METRICS_HEADERS: keyValueList({
      authorization: `Bearer ${Redacted.value(token)}`,
      "x-axiom-metrics-dataset": axiom.metrics.name,
    }),
    OTEL_EXPORTER_OTLP_METRICS_TEMPORALITY_PREFERENCE: "delta",
    OTEL_METRIC_EXPORT_INTERVAL: globalThis.String(Duration.toMillis(exportInterval)),
  };
});

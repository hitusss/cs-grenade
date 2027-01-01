import * as Axiom from "@alchemy.run/axiom";
import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Alchemy from "alchemy";
import * as Output from "alchemy/Output";
import * as RemovalPolicy from "alchemy/RemovalPolicy";
import { Config, Effect, Record, Schema } from "effect";

import { dashboardOf } from "./dashboard.ts";
import { isLocalRun, isPersistentStage } from "./stage.ts";

export const workerObservability = {
  enabled: true,
  logs: { enabled: true, invocationLogs: false },
  traces: { enabled: false },
};

export const AxiomBindings = Effect.gen(function* () {
  const { stage } = yield* Alchemy.Stack;

  const traceRatio = yield* Config.schema(
    Schema.Finite.check(Schema.isBetween({ minimum: 0, maximum: 1 })),
    "AXIOM_TRACE_RATIO",
  ).pipe(Config.withDefault(1));
  const prefix = `cs-grenade-${stage}`;
  const dataset = (signal: "logs" | "traces" | "metrics") =>
    Axiom.Dataset(`Axiom-${signal}`, {
      name: `${prefix}-${signal}`,
      kind: `otel:${signal}:v1`,
    }).pipe(RemovalPolicy.retain(isPersistentStage(stage)));
  const logs = yield* dataset("logs");
  const traces = yield* dataset("traces");
  const metrics = yield* dataset("metrics");
  const ingest = yield* Axiom.ApiToken("AxiomIngest", {
    name: `${prefix}-ingest`,
    datasetCapabilities: Output.map(Output.all(logs.name, traces.name, metrics.name), (names) =>
      Record.fromIterableWith(names, (name) => [name, { ingest: ["create" as const] }]),
    ),
  });

  yield* Axiom.Dashboard("AxiomDashboard", {
    dashboard: Output.map(
      Output.all(logs.name, metrics.name, traces.name),
      ([logName, metricName, traceName]) =>
        dashboardOf(`CS-Grenade ${stage}`, {
          logs: logName,
          metrics: metricName,
          traces: traceName,
        }),
    ),
  });

  const endpoints = Output.all(
    logs.name,
    logs.otelLogsEndpoint,
    traces.name,
    traces.otelTracesEndpoint,
    metrics.name,
    metrics.otelMetricsEndpoint,
  );

  return {
    CF_VERSION_METADATA: Cloudflare.Workers.VersionMetadata(),
    AXIOM_INGEST_TOKEN: ingest.token,
    AXIOM: Output.map(
      endpoints,
      ([logName, logUrl, traceName, traceUrl, metricName, metricUrl]) => ({
        stage,
        traceRatio,
        logs: { name: logName, url: logUrl },
        traces: { name: traceName, url: traceUrl },
        metrics: { name: metricName, url: metricUrl },
      }),
    ),
  };
});

export const Observability = Effect.gen(function* () {
  const local = yield* isLocalRun;
  if (local) {
    return {};
  }

  const { stage } = yield* Alchemy.Stack;
  const enabled = yield* Config.withDefault(Config.Boolean("AXIOM_ENABLED"), stage === "prod");
  if (!enabled) {
    return {};
  }

  return yield* AxiomBindings;
});

export type ObservabilityBindings = Effect.Success<typeof Observability>;

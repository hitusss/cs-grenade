import type { WorkerTelemetry } from "./policy.ts";

import { Context, Effect, Exit, Layer, Logger, Metric, Redacted, Scope, type Tracer } from "effect";
import { FetchHttpClient, type HttpClient } from "effect/http";

import { telemetryConfig, type TelemetryBindings } from "./config.ts";
import { exporters, reportExportIssue } from "./exporters.ts";
import { fallbackLogger } from "./fallback.ts";
import { observeRequest, type HttpRequest, type Route } from "./request.ts";

export interface Lifetime {
  waitUntil(promise: Promise<unknown>): void;
}

const localContext = (telemetry: WorkerTelemetry) =>
  Context.make(Metric.MetricRegistry, new Map()).pipe(
    Context.add(Logger.CurrentLoggers, new Set([fallbackLogger(telemetry)])),
  );

const workerContext = Effect.fnUntraced(function* (
  telemetry: WorkerTelemetry,
  env: TelemetryBindings,
  lifetime: Lifetime,
  transport: Layer.Layer<HttpClient.HttpClient>,
) {
  const settings = yield* Effect.exit(telemetryConfig(env));
  if (Exit.isFailure(settings)) {
    reportExportIssue(undefined, telemetry, "unknown", "initialization");
    return localContext(telemetry);
  }
  const { AXIOM: config, AXIOM_INGEST_TOKEN: token, CF_VERSION_METADATA: version } = settings.value;
  if (!config) return localContext(telemetry);
  if (!token || Redacted.value(token) === "") {
    reportExportIssue(config.stage, telemetry, "unknown", "missing_token");
    return localContext(telemetry);
  }
  const scope = yield* Scope.make("parallel");
  const run = Effect.runPromiseWith(yield* Effect.context<never>());
  yield* Effect.addFinalizer(() =>
    Effect.sync(() => {
      lifetime.waitUntil(run(Scope.close(scope, Exit.void)));
    }),
  );
  const built = yield* Effect.exit(
    Effect.suspend(() =>
      Layer.buildWithScope(exporters(telemetry, config, token, version?.id, transport), scope),
    ),
  );
  if (Exit.isSuccess(built)) return built.value;
  reportExportIssue(config.stage, telemetry, "unknown", "initialization");
  return localContext(telemetry);
});

export const makeWorkerRuntime = (transport: Layer.Layer<HttpClient.HttpClient>) => {
  const runWorker = <A, E>(
    telemetry: WorkerTelemetry,
    env: TelemetryBindings,
    lifetime: Lifetime,
    program: Effect.Effect<A, E>,
  ) =>
    Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const context = yield* workerContext(telemetry, env, lifetime, transport);
          return yield* Effect.provideContext(program, context);
        }),
      ),
    );
  const runRequest = <A extends { status: number }, E>(
    telemetry: WorkerTelemetry,
    env: TelemetryBindings,
    lifetime: Lifetime,
    request: HttpRequest,
    route: Route,
    handle: (span: Tracer.Span) => Effect.Effect<A, E>,
  ) => runWorker(telemetry, env, lifetime, observeRequest(telemetry, request, route, handle));
  return { runWorker, runRequest };
};

export const { runWorker, runRequest } = makeWorkerRuntime(FetchHttpClient.layer);

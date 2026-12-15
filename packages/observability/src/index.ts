import type * as HttpClient from "effect/http/HttpClient";
import type * as Tracer from "effect/Tracer";
import type { TelemetryBindings } from "./exporters.ts";

import * as Cause from "effect/Cause";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as Headers from "effect/http/Headers";
import * as HttpTraceContext from "effect/http/HttpTraceContext";
import * as Layer from "effect/Layer";
import * as Logger from "effect/Logger";
import * as Metric from "effect/Metric";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";
import * as References from "effect/References";
import * as Scope from "effect/Scope";

import { exporters, reportExportIssue, telemetryConfig } from "./exporters.ts";
import {
  requestDuration,
  requestFailed,
  requestFields,
  slowRequest,
  type WorkerTelemetry,
} from "./policy.ts";

export { requestFields, workerTelemetry } from "./policy.ts";

export type { TelemetryBindings } from "./exporters.ts";

export interface Lifetime {
  waitUntil(promise: Promise<unknown>): void;
}

const fallbackLogger = (telemetry: WorkerTelemetry) =>
  Logger.make(({ fiber, logLevel, message }) => {
    const annotations = fiber.getRef(References.CurrentLogAnnotations);
    const event = {
      service: telemetry.service,
      message: telemetry.message(Array.isArray(message) ? message[0] : message),
      ...Object.fromEntries(
        Object.entries(annotations).filter(([key]) => telemetry.fields.has(key)),
      ),
    };
    if (logLevel === "Error" || logLevel === "Fatal") console.error(event);
    else if (logLevel === "Warn") console.warn(event);
    else console.info(event);
  });

const makeRunWorker =
  (transport: Layer.Layer<HttpClient.HttpClient>) =>
  async <A, E>(
    telemetry: WorkerTelemetry,
    env: TelemetryBindings,
    lifetime: Lifetime,
    program: Effect.Effect<A, E>,
  ): Promise<A> => {
    const withoutExport = () =>
      Effect.runPromise(
        program.pipe(
          Effect.provideService(Metric.MetricRegistry, new Map()),
          Effect.provideService(Logger.CurrentLoggers, new Set([fallbackLogger(telemetry)])),
        ),
      );
    const settings = await Effect.runPromiseExit(telemetryConfig(env));
    if (Exit.isFailure(settings)) {
      reportExportIssue(undefined, telemetry, "unknown", "initialization");
      return withoutExport();
    }
    const {
      AXIOM: config,
      AXIOM_INGEST_TOKEN: token,
      CF_VERSION_METADATA: version,
    } = settings.value;
    if (!config) return withoutExport();
    if (!token || Redacted.value(token) === "") {
      reportExportIssue(config.stage, telemetry, "unknown", "missing_token");
      return withoutExport();
    }
    const scope = Scope.makeUnsafe("parallel");
    try {
      const layer = exporters(telemetry, config, token, version?.id, transport);
      const built = await Effect.runPromiseExit(Layer.buildWithScope(layer, scope));
      if (Exit.isFailure(built)) {
        reportExportIssue(config.stage, telemetry, "unknown", "initialization");
        return await withoutExport();
      }
      return await Effect.runPromiseWith(built.value)(program);
    } finally {
      lifetime.waitUntil(Effect.runPromise(Scope.close(scope, Exit.void)));
    }
  };

const methods = new Set([
  "GET",
  "POST",
  "HEAD",
  "PUT",
  "DELETE",
  "OPTIONS",
  "PATCH",
  "CONNECT",
  "TRACE",
]);

const duration = Metric.histogram(requestDuration, {
  attributes: { unit: "s" },
  boundaries: [0.005, 0.01, 0.025, 0.05, 0.075, 0.1, 0.25, 0.5, 0.75, 1, 2.5, 5, 7.5, 10, 30, 60],
});

interface HttpRequest {
  method: string;
  url: string;
  headers: { get(name: string): string | null };
}

type Route = "ssr" | "/api/*" | "/api/sync/:version/connect" | "unmatched";

export const traceparent = (span: Tracer.Span) =>
  HttpTraceContext.toHeaders(span).traceparent ?? "";

const recordRequest = Effect.fnUntraced(function* (
  telemetry: WorkerTelemetry,
  span: Tracer.Span,
  request: HttpRequest,
  route: Route,
  start: number,
  exit: Exit.Exit<{ status: number }, unknown>,
) {
  const elapsed = (yield* Clock.currentTimeMillis) - start;
  const status = Exit.isSuccess(exit)
    ? exit.value.status
    : Cause.hasInterruptsOnly(exit.cause)
      ? 499
      : 500;
  const template = span.attributes.get(requestFields.route);
  const attributes = {
    [requestFields.method]: methods.has(request.method) ? request.method : "_OTHER",
    [requestFields.scheme]: request.url.startsWith("https:") ? "https" : "http",
    [requestFields.route]: typeof template === "string" ? template : route,
    [requestFields.status]: String(status),
  };
  yield* Metric.update(Metric.withAttributes(duration, attributes), elapsed / 1000);
  const failure =
    span.attributes.get(requestFields.errorType) ??
    (Exit.isFailure(exit) ? telemetry.errorType(exit.cause) : String(status));
  const details = {
    ...attributes,
    [requestFields.status]: status,
    ...(status >= 500
      ? {
          [requestFields.errorType]: failure,
          [requestFields.errorCategory]: telemetry.errorCategory(failure),
        }
      : {}),
  };
  yield* Effect.annotateCurrentSpan(details);
  if (route === "/api/*" && Exit.isSuccess(exit)) return;
  if (status >= 500 || elapsed >= 2000) {
    const log = status >= 500 ? Effect.logError(requestFailed) : Effect.logWarning(slowRequest);
    yield* log.pipe(Effect.annotateLogs({ ...details, [requestFields.durationMs]: elapsed }));
  }
});

export const makeWorkerRuntime = (transport: Layer.Layer<HttpClient.HttpClient>) => {
  const runWorker = makeRunWorker(transport);
  const runRequest = <A extends { status: number }, E>(
    telemetry: WorkerTelemetry,
    env: TelemetryBindings,
    lifetime: Lifetime,
    request: HttpRequest,
    route: Route,
    handle: (span: Tracer.Span) => Effect.Effect<A, E>,
  ) => {
    const parent =
      telemetry.service === "web"
        ? undefined
        : Option.getOrUndefined(
            HttpTraceContext.w3c(
              Headers.fromInput({ traceparent: request.headers.get("traceparent") ?? "" }),
            ),
          );
    const program = Effect.useSpan(telemetry.requestSpan, { kind: "server", parent }, (span) =>
      Effect.gen(function* () {
        const start = yield* Clock.currentTimeMillis;
        return yield* Effect.suspend(() => handle(span)).pipe(
          Effect.onExit((exit) => recordRequest(telemetry, span, request, route, start, exit)),
        );
      }).pipe(Effect.withParentSpan(span, { captureStackTrace: false })),
    );
    return runWorker(telemetry, env, lifetime, program);
  };
  return { runWorker, runRequest };
};

export const { runWorker, runRequest } = makeWorkerRuntime(FetchHttpClient.layer);

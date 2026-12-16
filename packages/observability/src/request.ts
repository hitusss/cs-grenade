import { Cause, Clock, Effect, Exit, Metric, Option, type Tracer } from "effect";
import { Headers, HttpTraceContext } from "effect/http";

import {
  requestDuration,
  requestFailed,
  requestFields,
  slowRequest,
  type WorkerTelemetry,
} from "./policy.ts";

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

export interface HttpRequest {
  method: string;
  url: string;
  headers: { get(name: string): string | null };
}

export type Route = "ssr" | "/api/*" | "/api/sync/:version/connect" | "unmatched";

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

export const observeRequest = <A extends { status: number }, E>(
  telemetry: WorkerTelemetry,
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
  return Effect.useSpan(telemetry.requestSpan, { kind: "server", parent }, (span) =>
    Effect.gen(function* () {
      const start = yield* Clock.currentTimeMillis;
      return yield* Effect.suspend(() => handle(span)).pipe(
        Effect.onExit((exit) => recordRequest(telemetry, span, request, route, start, exit)),
      );
    }).pipe(Effect.withParentSpan(span, { captureStackTrace: false })),
  );
};

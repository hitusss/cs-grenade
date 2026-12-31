import {
  Array,
  Cause,
  Effect,
  Exit,
  Metric,
  Option,
  pipe,
  Predicate,
  Record,
  type Tracer,
} from "effect";
import { Headers, HttpTraceContext } from "effect/http";

import { errorCodeAttributesOf } from "./error-code.ts";
import { observeExit } from "./outcome.ts";
import { requestDuration, requestFields, slowRequest, type WorkerTelemetry } from "./policy.ts";

const methods = new globalThis.Set([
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
  readonly method: string;
  readonly url: string;
  readonly headers: { get(name: string): string | null };
}

export type Route = "ssr" | "/api/*" | "/api/sync/:version/connect" | "unmatched";

export const traceparentOf = (span: Tracer.Span) =>
  HttpTraceContext.toHeaders(span).traceparent ?? "";

interface RequestDetails {
  readonly request: HttpRequest;
  readonly route: Route;
}

export interface RequestHandler<A, E> extends RequestDetails {
  readonly handle: (span: Tracer.Span) => Effect.Effect<A, E>;
}

interface RequestResult extends RequestDetails {
  readonly span: Tracer.Span;
  readonly exit: Exit.Exit<{ status: number }, unknown>;
  readonly elapsedMs: number;
}

const recordRequest = Effect.fnUntraced(function* (
  telemetry: WorkerTelemetry,
  { span, request, route, exit, elapsedMs }: RequestResult,
) {
  const status = Exit.match(exit, {
    onSuccess: (response) => response.status,
    onFailure: (cause) => (Cause.hasInterruptsOnly(cause) ? 499 : 500),
  });
  const template = Option.liftPredicate(
    span.attributes.get(requestFields.route),
    Predicate.isString,
  );
  const attributes = {
    [requestFields.method]: methods.has(request.method) ? request.method : "_OTHER",
    [requestFields.scheme]: request.url.startsWith("https:") ? "https" : "http",
    [requestFields.route]: Option.getOrElse(template, () => route),
    [requestFields.status]: globalThis.String(status),
  };
  yield* Metric.update(Metric.withAttributes(duration, attributes), elapsedMs / 1000);

  const recordedFailure = Option.fromNullishOr(span.attributes.get(requestFields.errorType));
  const failure = Option.getOrElse(recordedFailure, () =>
    Exit.isFailure(exit) ? telemetry.errorType(exit.cause) : globalThis.String(status),
  );
  const category = telemetry.errorCategory(failure);
  const recorded = pipe(
    Array.fromIterable(span.attributes),
    Array.filter(([key]) => telemetry.fields.has(key)),
    Record.fromEntries,
  );
  const details = {
    ...(Exit.isFailure(exit) ? errorCodeAttributesOf(Cause.squash(exit.cause)) : {}),
    ...recorded,
    ...attributes,
    [requestFields.status]: status,
    ...(status >= 500
      ? {
          [requestFields.errorType]: failure,
          [requestFields.errorCategory]: category,
        }
      : {}),
  };
  yield* Effect.annotateCurrentSpan(details);

  if (route === "/api/*" && Exit.isSuccess(exit)) {
    return;
  }

  if (status >= 500 || elapsedMs >= 2000) {
    const log =
      status >= 500
        ? Effect.logError(telemetry.failureMessage(failure, category))
        : Effect.logWarning(slowRequest);
    yield* Effect.annotateLogs(log, { ...details, [requestFields.durationMs]: elapsedMs });
  }
});

export const observeRequest = <A extends { status: number }, E>(
  telemetry: WorkerTelemetry,
  { request, route, handle }: RequestHandler<A, E>,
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
    observeExit(
      Effect.suspend(() => handle(span)),
      (exit, elapsedMs) => recordRequest(telemetry, { span, request, route, exit, elapsedMs }),
    ).pipe(Effect.withParentSpan(span, { captureStackTrace: false })),
  );
};

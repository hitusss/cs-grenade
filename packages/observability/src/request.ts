import type { Tracer } from "effect";
import type { WorkerTelemetry } from "./policy.ts";

import { Array, Cause, Effect, Exit, Option, pipe, Predicate, Record } from "effect";
import { Headers, HttpTraceContext } from "effect/http";

import { clientClosedRequest } from "./disconnect.ts";
import { observeExit } from "./outcome.ts";
import { requestFields, slowRequest, slowRequestMillis } from "./policy.ts";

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

interface HttpRequest {
  readonly method: string;
  readonly url: string;
  readonly headers: { get(name: string): string | null };
}

export const syncConnectRoute = "/api/sync/:version/connect";

export type Route = "ssr" | "/api/*" | typeof syncConnectRoute | "unmatched";

export const traceparentOf = (span: Tracer.Span) =>
  HttpTraceContext.toHeaders(span).traceparent ?? "";

interface RequestDetails {
  readonly request: HttpRequest;
  readonly route: Route;
}

export interface RequestHandler<A, E> extends RequestDetails {
  readonly traced?: boolean;
  readonly handle: (span: Tracer.Span) => Effect.Effect<A, E>;
}

interface RequestResult extends RequestDetails {
  readonly span: Tracer.Span;
  readonly exit: Exit.Exit<{ status: number }, unknown>;
  readonly elapsedMillis: number;
}

const recordRequest = Effect.fnUntraced(function* (
  telemetry: WorkerTelemetry,
  { span, request, route, exit, elapsedMillis }: RequestResult,
) {
  const status = Exit.match(exit, {
    onSuccess: (response) => response.status,
    onFailure: (cause) => (Cause.hasInterruptsOnly(cause) ? clientClosedRequest : 500),
  });
  const method = methods.has(request.method) ? request.method : "_OTHER";
  const template = Option.getOrElse(
    Option.liftPredicate(span.attributes.get(requestFields.route), Predicate.isString),
    () => route,
  );

  const recorded: globalThis.Record<string, unknown> = {
    ...(Exit.isFailure(exit) ? telemetry.causeAttributesOf(exit.cause) : {}),
    ...pipe(
      Array.fromIterable(span.attributes),
      Array.filter(([key]) => telemetry.fields.has(key)),
      Record.fromEntries,
    ),
  };
  const failure = recorded[requestFields.errorType] ?? globalThis.String(status);
  const category = telemetry.errorCategory(failure);
  const details = {
    ...recorded,
    [requestFields.method]: method,
    [requestFields.scheme]: request.url.startsWith("https:") ? "https" : "http",
    [requestFields.route]: template,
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

  const logged = { ...details, [requestFields.durationMs]: elapsedMillis };
  if (status >= 500) {
    yield* Effect.annotateLogs(
      Effect.logError(telemetry.failureMessage(failure, category)),
      logged,
    );
  } else if (
    elapsedMillis >= slowRequestMillis &&
    !telemetry.isExpectedSlow({ method, route: template })
  ) {
    yield* Effect.annotateLogs(Effect.logWarning(slowRequest), logged);
  }
});

export const observeRequest = <A extends { status: number }, E>(
  telemetry: WorkerTelemetry,
  { request, route, handle, traced = true }: RequestHandler<A, E>,
) => {
  const parent =
    telemetry.service === "web"
      ? undefined
      : Option.getOrUndefined(
          HttpTraceContext.w3c(
            Headers.fromInput({ traceparent: request.headers.get("traceparent") ?? "" }),
          ),
        );

  return Effect.useSpan(
    telemetry.requestSpan,
    { kind: "server", parent, sampled: traced },
    (span) =>
      observeExit(
        Effect.suspend(() => handle(span)),
        (exit, elapsedMillis) =>
          recordRequest(telemetry, { span, request, route, exit, elapsedMillis }),
      ).pipe(Effect.withParentSpan(span, { captureStackTrace: false })),
  );
};

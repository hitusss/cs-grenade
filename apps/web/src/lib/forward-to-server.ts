import type { Tracer } from "effect";

import { Clock, Effect, Option, Schema } from "effect";

import { handlingTimeOf, traceparentOf } from "@cs-grenade/observability";

import { web } from "@/telemetry-names";
import { traceIdHeader } from "./trace-id";

const stallMillis = 1000;

export interface Server {
  fetch(request: globalThis.Request): Promise<Response>;
}

export class ServerUnreachable extends Schema.TaggedError<
  ServerUnreachable,
  { readonly brand: unique symbol }
>()("ServerUnreachable", { cause: Schema.Defect() }) {}

const untrustedTraceHeaders = [
  "tracestate",
  "baggage",
  "b3",
  "x-b3-traceid",
  "x-b3-spanid",
  "x-b3-sampled",
  "x-b3-flags",
];

const withTraceId = (response: Response, { traceId }: Tracer.Span) => {
  const traced = new Response(response.body, response);
  traced.headers.set(traceIdHeader, traceId);

  return traced;
};

const recordServerWait = Effect.fnUntraced(function* (waitMillis: number) {
  const attributes = { [web.fields.serverWait]: waitMillis };
  yield* Effect.annotateCurrentSpan(attributes);

  if (waitMillis >= stallMillis) {
    yield* Effect.annotateLogs(Effect.logWarning(web.messages.serverStalled), attributes);
  }
});

export const forwardToServer = Effect.fn(web.operations.forward)(function* (
  request: globalThis.Request,
  { server, span }: { readonly server: Server; readonly span: Tracer.Span },
) {
  const headers = new Headers(request.headers);
  for (const name of untrustedTraceHeaders) {
    headers.delete(name);
  }

  headers.set("traceparent", traceparentOf(span));

  const sentAt = yield* Clock.currentTimeMillis;
  const response = yield* Effect.tryPromise({
    try: (signal) => server.fetch(new globalThis.Request(request, { headers, signal })),
    catch: (cause) => new ServerUnreachable({ cause }),
  });
  const answeredAt = yield* Clock.currentTimeMillis;

  const handlingMillis = handlingTimeOf(response);
  if (Option.isSome(handlingMillis)) {
    yield* recordServerWait(answeredAt - sentAt - handlingMillis.value);
  }

  return response.status >= 500 ? withTraceId(response, span) : response;
});

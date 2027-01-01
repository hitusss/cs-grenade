import type { Tracer } from "effect";

import { Effect, Schema } from "effect";

import { traceparentOf } from "@cs-grenade/observability";

import { traceIdHeader } from "./trace-id";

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

export const forwardToServer = Effect.fn("Web.forward")(function* (
  request: globalThis.Request,
  { server, span }: { readonly server: Server; readonly span: Tracer.Span },
) {
  const headers = new Headers(request.headers);
  for (const name of untrustedTraceHeaders) {
    headers.delete(name);
  }
  headers.set("traceparent", traceparentOf(span));

  const response = yield* Effect.tryPromise({
    try: (signal) => server.fetch(new globalThis.Request(request, { headers, signal })),
    catch: (cause) => new ServerUnreachable({ cause }),
  });

  return response.status >= 500 ? withTraceId(response, span) : response;
});

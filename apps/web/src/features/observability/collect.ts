import { Data, Effect, Option, Schema } from "effect";

import { BrowserBatch } from "@cs-grenade/contracts/observability";
import { runWorker, type Lifetime, type TelemetryBindings } from "@cs-grenade/observability";
import { clientAddressHeader, isWithinRateLimit, type RateLimiter } from "@cs-grenade/utils";

import { record, recordLimiterFailure, telemetry } from "./metrics";

export interface BrowserBindings extends TelemetryBindings {
  BROWSER_LIMIT: RateLimiter;
}

const decode = Schema.decodeUnknownEffect(BrowserBatch, { onExcessProperty: "error" });

const empty = (status: number) => new Response(null, { status });

class BatchThrottled extends Data.TaggedError("BatchThrottled") {}

class BatchUnreadable extends Schema.TaggedError<
  BatchUnreadable,
  { readonly brand: unique symbol }
>()("BatchUnreadable", { cause: Schema.Defect() }) {}

const readBatch = Effect.fnUntraced(function* (request: globalThis.Request, limiter: RateLimiter) {
  const clientAddress = Option.fromNullishOr(request.headers.get(clientAddressHeader));
  const allowed = yield* isWithinRateLimit(limiter, clientAddress);
  if (!allowed) {
    return yield* new BatchThrottled();
  }

  const body = yield* Effect.tryPromise({
    try: () => request.text(),
    catch: (cause) => new BatchUnreadable({ cause }),
  });

  return yield* decode(body);
});

export async function collectBrowserTelemetry(
  request: globalThis.Request,
  { env, lifetime }: { readonly env: BrowserBindings; readonly lifetime: Lifetime },
) {
  if (request.method !== "POST") {
    return empty(405);
  }

  if (request.headers.get("origin") !== new URL(request.url).origin) {
    return empty(403);
  }

  if (!env.AXIOM || !env.AXIOM_INGEST_TOKEN) {
    return empty(204);
  }

  if (
    request.headers.get("content-type") !== "application/json" ||
    request.headers.has("content-encoding")
  ) {
    return empty(415);
  }

  const length = globalThis.Number(request.headers.get("content-length"));
  if (!globalThis.Number.isInteger(length) || length < 1 || length > 4096) {
    return empty(413);
  }

  const report = (program: Effect.Effect<void>) => runWorker(telemetry, { env, lifetime, program });

  const batch = await readBatch(request, env.BROWSER_LIMIT).pipe(
    Effect.catchTags({
      RateLimiterUnavailable: (failure) =>
        Effect.as(
          Effect.promise(() => report(recordLimiterFailure(failure))),
          empty(503),
        ),
      BatchThrottled: () => Effect.succeed(empty(429)),
      BatchUnreadable: () => Effect.succeed(empty(400)),
      SchemaError: () => Effect.succeed(empty(400)),
    }),
    Effect.satisfiesErrorType<never>(),
    Effect.runPromise,
  );
  if (batch instanceof Response) {
    return batch;
  }

  await report(Effect.forEach(batch, record, { discard: true }));

  return empty(204);
}

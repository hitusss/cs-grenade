import { Effect, Schema } from "effect";

import { BrowserBatch } from "@cs-grenade/contracts/observability";
import { runWorker, type Lifetime, type TelemetryBindings } from "@cs-grenade/observability";

import { record, telemetry } from "./metrics";

interface BrowserRateLimiter {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

export interface BrowserBindings extends TelemetryBindings {
  BROWSER_LIMIT: BrowserRateLimiter;
}

const decode = Schema.decodeUnknownEffect(BrowserBatch, { onExcessProperty: "error" });

const empty = (status: number) => new Response(null, { status });

class RateLimiterUnavailable extends Schema.TaggedError<
  RateLimiterUnavailable,
  { readonly brand: unique symbol }
>()("RateLimiterUnavailable", { cause: Schema.Defect() }) {}

class BatchThrottled extends Schema.TaggedError<
  BatchThrottled,
  { readonly brand: unique symbol }
>()("BatchThrottled", {}) {}

class BatchUnreadable extends Schema.TaggedError<
  BatchUnreadable,
  { readonly brand: unique symbol }
>()("BatchUnreadable", { cause: Schema.Defect() }) {}

const readBatch = Effect.fnUntraced(function* (request: Request, limiter: BrowserRateLimiter) {
  const key = request.headers.get("cf-connecting-ip") ?? "unknown";
  const { success } = yield* Effect.tryPromise({
    try: () => limiter.limit({ key }),
    catch: (cause) => new RateLimiterUnavailable({ cause }),
  });

  if (!success) {
    return yield* new BatchThrottled();
  }

  const body = yield* Effect.tryPromise({
    try: () => request.text(),
    catch: (cause) => new BatchUnreadable({ cause }),
  });

  return yield* decode(body);
});

export async function collectBrowserTelemetry(
  request: Request,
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

  const batch = await readBatch(request, env.BROWSER_LIMIT).pipe(
    Effect.catchTags({
      RateLimiterUnavailable: () => Effect.succeed(empty(503)),
      BatchThrottled: () => Effect.succeed(empty(429)),
      BatchUnreadable: () => Effect.succeed(empty(400)),
      SchemaError: () => Effect.succeed(empty(400)),
    }),
    Effect.runPromise,
  );
  if (batch instanceof Response) {
    return batch;
  }

  await runWorker(telemetry, {
    env,
    lifetime,
    program: Effect.forEach(batch, record, { discard: true }),
  });

  return empty(204);
}

import { Effect, Result, Schema } from "effect";

import { BrowserBatch } from "@cs-grenade/contracts/observability";
import { runWorker, type Lifetime, type TelemetryBindings } from "@cs-grenade/observability";

import { record, telemetry } from "./metrics";

export interface BrowserBindings extends TelemetryBindings {
  BROWSER_LIMIT: { limit(options: { key: string }): Promise<{ success: boolean }> };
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

const rejectionStatus = {
  RateLimiterUnavailable: 503,
  BatchThrottled: 429,
  BatchUnreadable: 400,
  SchemaError: 400,
} as const;

const readBatch = Effect.fnUntraced(function* (
  request: Request,
  limiter: BrowserBindings["BROWSER_LIMIT"],
) {
  const key = request.headers.get("cf-connecting-ip") ?? "unknown";
  const { success } = yield* Effect.tryPromise({
    try: () => limiter.limit({ key }),
    catch: (cause) => new RateLimiterUnavailable({ cause }),
  });
  if (!success) return yield* new BatchThrottled();
  const body = yield* Effect.tryPromise({
    try: () => request.text(),
    catch: (cause) => new BatchUnreadable({ cause }),
  });
  return yield* decode(body);
});

export async function collectBrowserTelemetry(
  request: Request,
  env: BrowserBindings,
  lifetime: Lifetime,
) {
  if (request.method !== "POST") return empty(405);
  if (request.headers.get("origin") !== new URL(request.url).origin) return empty(403);
  if (!env.AXIOM || !env.AXIOM_INGEST_TOKEN) return empty(204);
  if (
    request.headers.get("content-type") !== "application/json" ||
    request.headers.has("content-encoding")
  )
    return empty(415);
  const length = Number(request.headers.get("content-length"));
  if (!Number.isInteger(length) || length < 1 || length > 4096) return empty(413);
  const batch = await Effect.runPromise(Effect.result(readBatch(request, env.BROWSER_LIMIT)));
  if (Result.isFailure(batch)) return empty(rejectionStatus[batch.failure._tag]);
  await runWorker(
    telemetry,
    env,
    lifetime,
    Effect.forEach(batch.success, record, { discard: true }),
  );
  return empty(204);
}

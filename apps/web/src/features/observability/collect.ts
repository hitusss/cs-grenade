import { Effect, Schema } from "effect";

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

const readBatch = Effect.fn("BrowserTelemetry.readBatch")(
  function* (request: Request, limiter: BrowserBindings["BROWSER_LIMIT"]) {
    const key = request.headers.get("cf-connecting-ip") ?? "unknown";
    const { success } = yield* Effect.tryPromise({
      try: () => limiter.limit({ key }),
      catch: (cause) => new RateLimiterUnavailable({ cause }),
    });
    if (!success) return empty(429);
    const body = yield* Effect.tryPromise(() => request.text());
    return yield* decode(body);
  },
  Effect.catchTag("RateLimiterUnavailable", () => Effect.succeed(empty(503))),
  Effect.orElseSucceed(() => empty(400)),
);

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
  const batch = await Effect.runPromise(readBatch(request, env.BROWSER_LIMIT));
  if (batch instanceof Response) return batch;
  await runWorker(telemetry, env, lifetime, Effect.forEach(batch, record, { discard: true }));
  return empty(204);
}

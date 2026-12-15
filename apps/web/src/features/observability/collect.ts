import * as Effect from "effect/Effect";
import * as Metric from "effect/Metric";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { BrowserBatch, type BrowserEvent } from "@cs-grenade/contracts/observability";
import {
  runWorker,
  workerTelemetry,
  type Lifetime,
  type TelemetryBindings,
} from "@cs-grenade/observability";

export interface BrowserBindings extends TelemetryBindings {
  BROWSER_LIMIT: { limit(options: { key: string }): Promise<{ success: boolean }> };
}

const names = {
  LCP: "browser.lcp",
  INP: "browser.inp",
  CLS: "browser.cls",
  exceptions: "browser.exceptions",
  connection: "browser.zero.connection.states",
  conversion: "browser.media.conversion.duration",
} as const;
const exceptionMessage = "Browser exception";
const telemetry = workerTelemetry("browser", {
  metrics: Object.values(names),
  fields: ["format", "outcome", "connection.state"],
  messages: [exceptionMessage],
});
const seconds = (name: string, boundaries: number[]) =>
  Metric.histogram(name, { attributes: { unit: "s" }, boundaries });
const timings = {
  LCP: seconds(names.LCP, [0.25, 0.5, 1, 1.5, 2, 2.5, 3, 4, 5, 10, 30]),
  INP: seconds(names.INP, [0.016, 0.05, 0.1, 0.2, 0.3, 0.5, 1, 2, 5]),
};
const layout = Metric.histogram(names.CLS, {
  boundaries: [0, 0.01, 0.05, 0.1, 0.15, 0.25, 0.5, 1, 2, 5],
});
const conversion = seconds(
  names.conversion,
  [0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10, 30, 60, 120, 300, 600],
);
const exceptions = Metric.counter(names.exceptions, { incremental: true });
const connections = Metric.counter(names.connection, { incremental: true });

const record = Effect.fnUntraced(function* (event: BrowserEvent) {
  switch (event.type) {
    case "LCP":
    case "INP":
      return yield* Metric.update(timings[event.type], event.value / 1000);
    case "CLS":
      return yield* Metric.update(layout, event.value);
    case "conversion":
      return yield* Metric.update(
        Metric.withAttributes(conversion, { format: event.format, outcome: event.outcome }),
        event.durationMs / 1000,
      );
    case "connection":
      return yield* Metric.update(
        Metric.withAttributes(connections, { "connection.state": event.state }),
        1,
      );
    case "exception": {
      const attributes = { "error.type": event.kind };
      yield* Metric.update(Metric.withAttributes(exceptions, attributes), 1);
      return yield* Effect.logError(exceptionMessage).pipe(Effect.annotateLogs(attributes));
    }
  }
});

const decode = Schema.decodeUnknownOption(BrowserBatch, { onExcessProperty: "error" });
const empty = (status: number) => new Response(null, { status });

class RateLimiterUnavailable extends Schema.TaggedError<
  RateLimiterUnavailable,
  { readonly brand: unique symbol }
>()("RateLimiterUnavailable", { cause: Schema.Defect() }) {}

const checkLimit = Effect.fn("BrowserTelemetry.checkLimit")(function* (
  limiter: BrowserBindings["BROWSER_LIMIT"],
  key: string,
) {
  return yield* Effect.tryPromise({
    try: () => limiter.limit({ key }),
    catch: (cause) => new RateLimiterUnavailable({ cause }),
  });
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
  const key = request.headers.get("cf-connecting-ip") ?? "unknown";
  const denial = await Effect.runPromise(
    checkLimit(env.BROWSER_LIMIT, key).pipe(
      Effect.match({
        onFailure: () => empty(503),
        onSuccess: ({ success }) => (success ? undefined : empty(429)),
      }),
    ),
  );
  if (denial) return denial;
  const batch = decode(await request.text().catch(() => ""));
  if (Option.isNone(batch)) return empty(400);
  await runWorker(telemetry, env, lifetime, Effect.forEach(batch.value, record, { discard: true }));
  return empty(204);
}

import type { Lifetime, TelemetryBindings } from "@cs-grenade/observability";
import type { RateLimiter } from "@cs-grenade/utils";
import type { ReportRefusal } from "./metrics";

import { Data, Effect, Option, Schema } from "effect";

import { BrowserBatch } from "@cs-grenade/contracts/observability";
import { runWorker } from "@cs-grenade/observability";
import { clientAddressHeader, isWithinRateLimit } from "@cs-grenade/utils";

import { record, recordLimiterFailure, recordRefusedReports, telemetry } from "./metrics";

export interface BrowserBindings extends TelemetryBindings {
  readonly BROWSER_LIMIT: RateLimiter;
}

const decode = Schema.decodeUnknownEffect(BrowserBatch, { onExcessProperty: "error" });

const maxBodyBytes = 8192;

const empty = (status: number) => new Response(null, { status });

const refusalStatus = {
  RateLimited: 429,
  ContentTypeNotAllowed: 415,
  ReportTooLarge: 413,
  ReportUnreadable: 400,
  ReportInvalid: 400,
} as const satisfies globalThis.Record<ReportRefusal, number>;

class ReportRefused extends Data.TaggedError("ReportRefused")<{
  readonly reason: ReportRefusal;
}> {}

const readBatch = Effect.fnUntraced(function* (request: globalThis.Request, limiter: RateLimiter) {
  const clientAddress = Option.fromNullishOr(request.headers.get(clientAddressHeader));
  const allowed = yield* isWithinRateLimit(limiter, clientAddress);
  if (!allowed) {
    return yield* new ReportRefused({ reason: "RateLimited" });
  }

  if (
    request.headers.get("content-type") !== "application/json" ||
    request.headers.has("content-encoding")
  ) {
    return yield* new ReportRefused({ reason: "ContentTypeNotAllowed" });
  }

  const length = globalThis.Number(request.headers.get("content-length"));
  if (!globalThis.Number.isInteger(length) || length < 1 || length > maxBodyBytes) {
    return yield* new ReportRefused({ reason: "ReportTooLarge" });
  }

  const body = yield* Effect.tryPromise({
    try: () => request.text(),
    catch: () => new ReportRefused({ reason: "ReportUnreadable" }),
  });

  return yield* Effect.mapError(decode(body), () => new ReportRefused({ reason: "ReportInvalid" }));
});

let rateLimitedReports = 0;

const recordRateLimited = Effect.suspend(() => {
  const count = rateLimitedReports;
  rateLimitedReports = 0;

  return count === 0 ? Effect.void : recordRefusedReports("RateLimited", count);
});

interface Answer {
  readonly status: number;
  readonly telemetry: Option.Option<Effect.Effect<void>>;
}

const refuse = ({ reason }: ReportRefused): Answer => {
  const status = refusalStatus[reason];
  if (reason === "RateLimited") {
    rateLimitedReports++;

    return { status, telemetry: Option.none() };
  }

  return { status, telemetry: Option.some(recordRefusedReports(reason, 1)) };
};

export const collectBrowserTelemetry = async (
  request: globalThis.Request,
  { env, lifetime }: { readonly env: BrowserBindings; readonly lifetime: Lifetime },
) => {
  if (request.method !== "POST") {
    return empty(405);
  }

  if (request.headers.get("origin") !== new URL(request.url).origin) {
    return empty(403);
  }

  if (!env.AXIOM || !env.AXIOM_INGEST_TOKEN) {
    return empty(204);
  }

  const answer = await readBatch(request, env.BROWSER_LIMIT).pipe(
    Effect.map((batch): Answer => ({
      status: 204,
      telemetry: Option.some(Effect.forEach(batch, record, { discard: true })),
    })),
    Effect.catchTags({
      RateLimiterUnavailable: (failure) =>
        Effect.succeed<Answer>({
          status: 503,
          telemetry: Option.some(recordLimiterFailure(failure)),
        }),
      ReportRefused: (refusal) => Effect.succeed(refuse(refusal)),
    }),
    Effect.satisfiesErrorType<never>(),
    Effect.runPromise,
  );
  if (Option.isSome(answer.telemetry)) {
    const program = Effect.andThen(recordRateLimited, answer.telemetry.value);
    await runWorker(telemetry, { env, lifetime, program });
  }

  return empty(answer.status);
};

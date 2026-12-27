import { Effect, Option, Schema } from "effect";

import { clientNetworkOf } from "./client-network.ts";

export interface RateLimiter {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

export class RateLimiterUnavailable extends Schema.TaggedError<
  RateLimiterUnavailable,
  { readonly brand: unique symbol }
>()("RateLimiterUnavailable", { cause: Schema.Defect() }) {}

export const rateLimitErrors = {
  [RateLimiterUnavailable.identifier]: "upstream",
} as const;

export const isWithinRateLimit = Effect.fnUntraced(function* (
  limiter: RateLimiter,
  clientAddress: Option.Option<string>,
) {
  const key = Option.match(clientAddress, { onNone: () => "unknown", onSome: clientNetworkOf });
  const { success } = yield* Effect.tryPromise({
    try: () => limiter.limit({ key }),
    catch: (cause) => new RateLimiterUnavailable({ cause }),
  });

  return success;
});

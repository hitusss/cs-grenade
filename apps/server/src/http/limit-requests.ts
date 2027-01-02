import type { RateLimiter, RateLimiterUnavailable } from "@cs-grenade/utils";

import { Context, Effect } from "effect";
import { Headers, HttpServerRequest, HttpServerResponse } from "effect/http";

import { TooManyRequests } from "@cs-grenade/contracts/too-many-requests";
import { failureAttributesOf } from "@cs-grenade/observability/policy";
import { clientAddressHeader, isWithinRateLimit } from "@cs-grenade/utils";

export class ApiRateLimiter extends Context.Service<ApiRateLimiter, RateLimiter>()(
  "@cs-grenade/server/http/limit-requests/ApiRateLimiter",
) {}

const isAllowed = Effect.gen(function* () {
  const limiter = yield* ApiRateLimiter;
  const { headers } = yield* HttpServerRequest.HttpServerRequest;

  return yield* isWithinRateLimit(limiter, Headers.get(headers, clientAddressHeader));
});

const allowDuringOutage = Effect.fnUntraced(function* (failure: RateLimiterUnavailable) {
  yield* Effect.annotateCurrentSpan(failureAttributesOf(failure));

  return true;
});

export const limitRequests = Effect.fnUntraced(function* <A, E, R>(
  respond: Effect.Effect<A, E, R>,
) {
  const allowed = yield* Effect.catchTag(isAllowed, "RateLimiterUnavailable", allowDuringOutage);
  if (!allowed) {
    return yield* new TooManyRequests();
  }

  return yield* respond;
});

export const tooManyRequestsResponse = Effect.succeed(HttpServerResponse.empty({ status: 429 }));

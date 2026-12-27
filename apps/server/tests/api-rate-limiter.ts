import type { RateLimiter } from "@cs-grenade/utils";

import { Layer } from "effect";

import { ApiRateLimiter } from "@/http/limit-requests";

export const apiRateLimiter = (limiter: RateLimiter) => Layer.succeed(ApiRateLimiter, limiter);

export const unlimitedRequests = apiRateLimiter({
  limit: () => Promise.resolve({ success: true }),
});

import type { RateLimiter } from "@cs-grenade/utils";

import { Layer } from "effect";

import { ApiRateLimiter } from "@/http/limit-requests";

export const apiRateLimiter = (limit: RateLimiter["limit"]) =>
  Layer.succeed(ApiRateLimiter, { limit });

export const unlimitedRequests = apiRateLimiter(() => Promise.resolve({ success: true }));

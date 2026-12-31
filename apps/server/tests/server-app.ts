import { Layer } from "effect";
import { HttpRouter } from "effect/http";

import { ServerRoutes } from "@/http/router";
import { unlimitedRequests } from "./api-rate-limiter.ts";
import { unusedMediaStore } from "./unused-media-store.ts";

export const makeServerApp = (rateLimiter = unlimitedRequests) =>
  HttpRouter.toWebHandler(
    ServerRoutes.pipe(HttpRouter.provideRequest(Layer.merge(unusedMediaStore, rateLimiter))),
    { disableLogger: true },
  );

import { Layer } from "effect";
import { HttpRouter } from "effect/http";

import { ServerRoutes } from "@/http/router";
import { unlimitedRequests } from "./api-rate-limiter.ts";
import { unusedMediaStore } from "./unused-media-store.ts";

export const makeServerApp = () =>
  HttpRouter.toWebHandler(
    ServerRoutes.pipe(HttpRouter.provideRequest(Layer.merge(unusedMediaStore, unlimitedRequests))),
    { disableLogger: true },
  );

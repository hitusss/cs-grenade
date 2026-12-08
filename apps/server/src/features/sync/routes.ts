import * as Effect from "effect/Effect";
import * as HttpRouter from "effect/http/HttpRouter";
import * as Layer from "effect/Layer";

import { RequestServices } from "../../http/request-services.ts";
import { syncMutate, syncQuery } from "./handlers.ts";

export const SyncRoutes = Layer.mergeAll(
  HttpRouter.add("POST", "/api/sync/query", syncQuery.pipe(Effect.provide(RequestServices))),
  HttpRouter.add("POST", "/api/sync/mutate", syncMutate.pipe(Effect.provide(RequestServices))),
);

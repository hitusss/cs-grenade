import { Effect, Layer } from "effect";
import { HttpRouter } from "effect/http";

import { RequestServices } from "@/http/request-services";
import { syncMutate, syncQuery } from "./handlers.ts";

export const SyncRoutes = Layer.mergeAll(
  HttpRouter.add("POST", "/api/sync/query", syncQuery.pipe(Effect.provide(RequestServices))),
  HttpRouter.add("POST", "/api/sync/mutate", syncMutate.pipe(Effect.provide(RequestServices))),
);

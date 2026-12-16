import { Effect, Layer } from "effect";
import { HttpRouter } from "effect/http";

import { MutationServices, QueryServices } from "@/http/request-services";
import { unavailableResponse } from "@/http/unavailable";
import { syncMutate, syncQuery } from "./handlers.ts";

export const SyncRoutes = Layer.mergeAll(
  HttpRouter.add(
    "POST",
    "/api/sync/query",
    syncQuery.pipe(
      Effect.provide(QueryServices),
      Effect.catchTag(
        ["ConfigError", "AuthError", "MemberAccessError", "SyncError"],
        unavailableResponse,
      ),
    ),
  ),
  HttpRouter.add(
    "POST",
    "/api/sync/mutate",
    syncMutate.pipe(
      Effect.provide(MutationServices),
      Effect.catchTag(["ConfigError", "AuthError", "SyncError"], unavailableResponse),
    ),
  ),
);

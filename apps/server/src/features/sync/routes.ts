import { Effect, Layer } from "effect";
import { HttpRouter } from "effect/http";

import { Database } from "@cs-grenade/db";

import { ZeroApiKey } from "@/config";
import { MemberAccess } from "@/features/access/member-access";
import { Auth } from "@/features/auth/auth";
import { unavailableResponse } from "@/http/unavailable";
import { syncMutate, syncQuery } from "./handlers.ts";
import { syncMutatePath, syncQueryPath } from "./paths.ts";

const QueryServices = Layer.provide(
  Layer.mergeAll(Auth.layer, MemberAccess.layer, ZeroApiKey.layer),
  Database.layer,
);

const MutationServices = Layer.provideMerge(
  Layer.merge(Auth.layer, ZeroApiKey.layer),
  Database.layer,
);

export const SyncRoutes = Layer.mergeAll(
  HttpRouter.add(
    "POST",
    syncQueryPath,
    syncQuery.pipe(
      Effect.provide(QueryServices),
      Effect.catchTag(
        ["ConfigError", "AuthError", "InvalidSessionUserId", "MemberAccessError", "SyncError"],
        unavailableResponse,
      ),
    ),
  ),
  HttpRouter.add(
    "POST",
    syncMutatePath,
    syncMutate.pipe(
      Effect.provide(MutationServices),
      Effect.catchTag(
        ["ConfigError", "AuthError", "InvalidSessionUserId", "SyncError"],
        unavailableResponse,
      ),
    ),
  ),
);

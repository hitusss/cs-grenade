import { Effect, FileSystem, Layer, Path } from "effect";
import { Etag, HttpPlatform, HttpRouter } from "effect/http";
import { HttpApiBuilder } from "effect/http-api";

import { ServerApi } from "@cs-grenade/contracts/api";
import { requestFields } from "@cs-grenade/observability";

import { AuthRoutes } from "@/features/auth/routes";
import { InviteHandlers } from "@/features/invites/handlers";
import { MediaHandlers } from "@/features/media/handlers";
import { OwnershipHandlers } from "@/features/ownership/handlers";
import { SyncRoutes } from "@/features/sync/routes";
import { SystemHandlers } from "@/features/system/handlers";
import { telemetry } from "@/observability";

const routeTelemetry = HttpRouter.middleware((handler) =>
  Effect.gen(function* () {
    const { route } = yield* HttpRouter.RouteContext;
    yield* Effect.annotateCurrentSpan(requestFields.route, route.path);
    return yield* handler.pipe(
      Effect.tapCause((cause) =>
        Effect.annotateCurrentSpan(requestFields.errorType, telemetry.errorType(cause)),
      ),
    );
  }),
).layer;

export const ServerRoutes = HttpApiBuilder.layer(ServerApi).pipe(
  Layer.provide([SystemHandlers, OwnershipHandlers, InviteHandlers, MediaHandlers]),
  Layer.merge(AuthRoutes),
  Layer.merge(SyncRoutes),
  Layer.provide(routeTelemetry),
  Layer.provide([HttpPlatform.layer, Path.layer, Etag.layerWeak]),
  Layer.provide(FileSystem.layerNoop({})),
);

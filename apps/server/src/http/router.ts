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

const apiHandlers = Layer.mergeAll(
  SystemHandlers,
  OwnershipHandlers,
  InviteHandlers,
  MediaHandlers,
);

const externalRoutes = Layer.merge(AuthRoutes, SyncRoutes);

const routeTelemetry = HttpRouter.middleware((handler) =>
  Effect.gen(function* () {
    const { route } = yield* HttpRouter.RouteContext;
    yield* Effect.annotateCurrentSpan(requestFields.route, route.path);

    return yield* Effect.tapCause(handler, (cause) =>
      Effect.annotateCurrentSpan(requestFields.errorType, telemetry.errorType(cause)),
    );
  }),
).layer;

export const ServerRoutes = HttpApiBuilder.layer(ServerApi).pipe(
  Layer.provide(apiHandlers),
  Layer.merge(externalRoutes),
  Layer.provide(routeTelemetry),
  Layer.provide([HttpPlatform.layer, Path.layer, Etag.layerWeak]),
  Layer.provide(FileSystem.layerNoop({})),
);

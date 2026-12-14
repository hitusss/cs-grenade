import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as HttpApiBuilder from "effect/http-api/HttpApiBuilder";
import * as Etag from "effect/http/Etag";
import * as HttpPlatform from "effect/http/HttpPlatform";
import * as HttpRouter from "effect/http/HttpRouter";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";

import { ServerApi } from "@cs-grenade/contracts/api";
import { requestFields } from "@cs-grenade/observability";

import { AuthRoutes } from "../features/auth/routes.ts";
import { InviteHandlers } from "../features/invites/handlers.ts";
import { MediaHandlers } from "../features/media/handlers.ts";
import { OwnershipHandlers } from "../features/ownership/handlers.ts";
import { SyncRoutes } from "../features/sync/routes.ts";
import { SystemHandlers } from "../features/system/handlers.ts";
import { telemetry } from "../observability.ts";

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

import type { ZeroCache, ZeroCacheBindings } from "@/features/sync/zero-cache";

import { ConfigProvider, Context, Effect } from "effect";
import { HttpMiddleware, HttpRouter, HttpServerResponse } from "effect/http";

import { requestFields, runRequest, runWorker, traceparent } from "@cs-grenade/observability";

import { scheduledCleanup } from "@/features/media/clean-up";
import { MediaStore, mediaStoreFromBucket } from "@/features/media/media-store";
import { routeToZeroCache } from "@/features/sync/zero-route";
import { ServerRoutes } from "@/http/router";
import { unavailableResponse } from "@/http/unavailable";
import { AppOrigin, requestConfig, type ConfigBindings } from "./config.ts";
import { telemetry } from "./observability.ts";

export { ZeroCache } from "@/features/sync/zero-cache";

interface ServerBindings extends ZeroCacheBindings, ConfigBindings {
  HYPERDRIVE: Hyperdrive;
  MEDIA: R2Bucket;
  ZERO_CACHE: DurableObjectNamespace<ZeroCache>;
}

const app = HttpRouter.toWebHandler(ServerRoutes, { disableLogger: true });

const configOf = (env: ServerBindings) => requestConfig(env, env.HYPERDRIVE.connectionString);

const bindingsOf = (env: ServerBindings) =>
  Context.make(ConfigProvider.ConfigProvider, configOf(env)).pipe(
    Context.add(MediaStore, mediaStoreFromBucket(env.MEDIA)),
  );

export default {
  fetch(request: Request, env: ServerBindings, context: ExecutionContext) {
    return runRequest(telemetry, env, context, request, "unmatched", (span) =>
      Effect.gen(function* () {
        const zero = routeToZeroCache(request, env.ZERO_CACHE, traceparent(span));
        if (zero !== undefined) {
          yield* Effect.annotateCurrentSpan(requestFields.route, "/api/sync/:version/connect");
          return yield* zero.pipe(
            Effect.provide(AppOrigin.layer),
            Effect.provideService(ConfigProvider.ConfigProvider, configOf(env)),
            Effect.catchTag(["ConfigError", "SyncError"], (failure) =>
              Effect.map(unavailableResponse(failure), (response) =>
                HttpServerResponse.toWeb(response),
              ),
            ),
          );
        }
        const services = (yield* Effect.context<never>()).pipe(
          Context.merge(bindingsOf(env)),
          Context.add(HttpMiddleware.TracerDisabledWhen, () => true),
        );
        return yield* Effect.promise(() => app.handler(request, services));
      }),
    );
  },
  scheduled(_controller: ScheduledController, env: ServerBindings, context: ExecutionContext) {
    context.waitUntil(
      runWorker(
        telemetry,
        env,
        context,
        scheduledCleanup.pipe(Effect.provideContext(bindingsOf(env))),
      ),
    );
  },
};

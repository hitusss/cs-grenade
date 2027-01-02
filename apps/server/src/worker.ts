import type { RateLimiter } from "@cs-grenade/utils";
import type { ConfigBindings } from "./config.ts";
import type { ZeroCache, ZeroCacheBindings } from "@/features/sync/zero-cache";

import { ConfigProvider, Context, Effect, Layer, Option } from "effect";
import { HttpMiddleware, HttpRouter, HttpServerResponse } from "effect/http";

import { Database } from "@cs-grenade/db";
import {
  reportHandlingTime,
  runRequest,
  runWorker,
  stopOnDisconnect,
  syncConnectRoute,
  traceparentOf,
} from "@cs-grenade/observability";
import { requestFields } from "@cs-grenade/observability/policy";

import { Auth } from "@/features/auth/auth";
import { MediaStore, mediaStoreFromBucket } from "@/features/media/media-store";
import { scheduledCleanup } from "@/features/media/scheduled-clean-up";
import { routeToZeroCache } from "@/features/sync/zero-route";
import { ApiRateLimiter } from "@/http/limit-requests";
import { ServerRoutes } from "@/http/router";
import { unavailableResponse } from "@/http/unavailable";
import { AppOrigin, requestConfig } from "./config.ts";
import { telemetry } from "./observability.ts";
import { fields } from "./telemetry-names.ts";

export { ZeroCache } from "@/features/sync/zero-cache";

interface ServerBindings extends ZeroCacheBindings, ConfigBindings {
  readonly HYPERDRIVE: Hyperdrive;
  readonly MEDIA: R2Bucket;
  readonly API_LIMIT: RateLimiter;
  readonly ZERO_CACHE: DurableObjectNamespace<ZeroCache>;
  readonly ZERO_CACHE_REGION?: DurableObjectLocationHint;
}

let hasAnswered = false;

const app = HttpRouter.toWebHandler(ServerRoutes, { disableLogger: true });

const ConnectionServices = Layer.merge(AppOrigin.layer, Layer.provide(Auth.layer, Database.layer));

const configOf = (env: ServerBindings) => requestConfig(env, env.HYPERDRIVE.connectionString);

const bindingsOf = (env: ServerBindings) =>
  Context.add(
    Context.make(ConfigProvider.ConfigProvider, configOf(env)),
    MediaStore,
    mediaStoreFromBucket(env.MEDIA),
  );

export default {
  fetch(request: globalThis.Request, env: ServerBindings, context: ExecutionContext) {
    return runRequest(telemetry, {
      env,
      lifetime: context,
      request,
      route: "unmatched",
      handle: (span) =>
        Effect.gen(function* () {
          yield* Effect.annotateCurrentSpan(fields.coldStart, !hasAnswered);

          const zeroRoute = routeToZeroCache(request, {
            zeroCache: env.ZERO_CACHE,
            region: env.ZERO_CACHE_REGION,
            traceparent: traceparentOf(span),
          });
          if (Option.isSome(zeroRoute)) {
            yield* Effect.annotateCurrentSpan(requestFields.route, syncConnectRoute);

            return yield* zeroRoute.value.pipe(
              Effect.provide(ConnectionServices),
              Effect.provideService(ConfigProvider.ConfigProvider, configOf(env)),
              Effect.catchTag(["ConfigError", "AuthError", "SyncForwardFailed"], (failure) =>
                Effect.map(unavailableResponse(failure), HttpServerResponse.toWeb),
              ),
              stopOnDisconnect(request),
            );
          } else {
            const context = yield* Effect.context<never>();
            const services = context.pipe(
              Context.merge(bindingsOf(env)),
              Context.add(ApiRateLimiter, env.API_LIMIT),
              Context.add(HttpMiddleware.TracerDisabledWhen, () => true),
            );

            return yield* Effect.promise(() => app.handler(request, services));
          }
        }).pipe(
          reportHandlingTime,
          Effect.ensuring(
            Effect.sync(() => {
              hasAnswered = true;
            }),
          ),
        ),
    });
  },
  scheduled(_controller: ScheduledController, env: ServerBindings, context: ExecutionContext) {
    context.waitUntil(
      runWorker(telemetry, {
        env,
        lifetime: context,
        program: Effect.provideContext(scheduledCleanup, bindingsOf(env)),
      }),
    );
  },
};

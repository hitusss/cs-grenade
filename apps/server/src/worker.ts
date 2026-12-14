import type { ZeroCache, ZeroCacheBindings } from "./features/sync/zero-cache.ts";

import * as ConfigProvider from "effect/ConfigProvider";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as HttpMiddleware from "effect/http/HttpMiddleware";
import * as HttpRouter from "effect/http/HttpRouter";

import { requestFields, runRequest, runWorker, traceparent } from "@cs-grenade/observability";

import { requestConfig, type ConfigBindings } from "./config.ts";
import { scheduledCleanup } from "./features/media/clean-up.ts";
import { MediaStore, mediaStoreFromBucket } from "./features/media/media-store.ts";
import { routeToZeroCache } from "./features/sync/zero-route.ts";
import { ServerRoutes } from "./http/router.ts";
import { telemetry } from "./observability.ts";

export { ZeroCache } from "./features/sync/zero-cache.ts";

interface ServerBindings extends ZeroCacheBindings, ConfigBindings {
  HYPERDRIVE: Hyperdrive;
  MEDIA: R2Bucket;
  ZERO_CACHE: DurableObjectNamespace<ZeroCache>;
}

const app = HttpRouter.toWebHandler(ServerRoutes, { disableLogger: true });

const bindingsOf = (env: ServerBindings) =>
  Context.make(
    ConfigProvider.ConfigProvider,
    requestConfig(env, env.HYPERDRIVE.connectionString),
  ).pipe(Context.add(MediaStore, mediaStoreFromBucket(env.MEDIA)));

export default {
  fetch(request: Request, env: ServerBindings, context: ExecutionContext) {
    return runRequest(telemetry, env, context, request, "unmatched", (span) =>
      Effect.gen(function* () {
        const zero = routeToZeroCache(
          request,
          env.ZERO_CACHE,
          new URL(env.BETTER_AUTH_URL).origin,
          traceparent(span),
        );
        if (zero !== undefined) {
          yield* Effect.annotateCurrentSpan(requestFields.route, "/api/sync/:version/connect");
          return yield* Effect.promise(async () => zero);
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

import type { ZeroCache, ZeroCacheBindings } from "./features/sync/zero-cache.ts";

import * as ConfigProvider from "effect/ConfigProvider";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as HttpRouter from "effect/http/HttpRouter";
import * as Layer from "effect/Layer";

import { Database } from "@cs-grenade/db";

import { cleanUpUnusedMedia } from "./features/media/clean-up.ts";
import { MediaRecords } from "./features/media/media-records.ts";
import { MediaStore, mediaStoreFromBucket } from "./features/media/media-store.ts";
import { routeToZeroCache } from "./features/sync/zero-route.ts";
import { ServerRoutes } from "./http/router.ts";

export { ZeroCache } from "./features/sync/zero-cache.ts";

interface ServerBindings extends ZeroCacheBindings {
  HYPERDRIVE: Hyperdrive;
  MEDIA: R2Bucket;
  ZERO_CACHE: DurableObjectNamespace<ZeroCache>;
  BETTER_AUTH_URL: string;
  BETTER_AUTH_SECRET: string;
  OWNER_SETUP_TOKEN: string;
  DISCORD_CLIENT_ID: string;
  DISCORD_CLIENT_SECRET: string;
}

const app = HttpRouter.toWebHandler(ServerRoutes);

/** The services every request and scheduled job gets from the worker's bindings. */
const bindingsOf = (env: ServerBindings) =>
  Context.make(
    ConfigProvider.ConfigProvider,
    ConfigProvider.fromUnknown({ ...env, DATABASE_URL: env.HYPERDRIVE.connectionString }),
  ).pipe(Context.add(MediaStore, mediaStoreFromBucket(env.MEDIA)));

export default {
  fetch(request: Request, env: ServerBindings) {
    const zero = routeToZeroCache(request, env.ZERO_CACHE, new URL(env.BETTER_AUTH_URL).origin);
    if (zero !== undefined) return zero;
    return app.handler(request, bindingsOf(env));
  },
  /** Runs on the Cron Triggers set in `infra/src/server.ts`. */
  scheduled(_controller: ScheduledController, env: ServerBindings, context: ExecutionContext) {
    context.waitUntil(
      Effect.runPromise(
        cleanUpUnusedMedia().pipe(
          Effect.provide(MediaRecords.layer.pipe(Layer.provide(Database.layer))),
          Effect.provideContext(bindingsOf(env)),
        ),
      ),
    );
  },
};

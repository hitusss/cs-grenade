import type { ZeroCache, ZeroCacheBindings } from "./features/sync/zero-cache.ts";

import * as ConfigProvider from "effect/ConfigProvider";
import * as Context from "effect/Context";
import * as HttpRouter from "effect/http/HttpRouter";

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

export default {
  fetch(request: Request, env: ServerBindings) {
    const zero = routeToZeroCache(request, env.ZERO_CACHE, new URL(env.BETTER_AUTH_URL).origin);
    if (zero !== undefined) return zero;
    return app.handler(
      request,
      Context.make(
        ConfigProvider.ConfigProvider,
        ConfigProvider.fromUnknown({ ...env, DATABASE_URL: env.HYPERDRIVE.connectionString }),
      ),
    );
  },
};

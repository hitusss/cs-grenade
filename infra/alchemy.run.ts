import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Docker from "@alchemy.run/docker";
import * as Neon from "@alchemy.run/neon";
import * as Alchemy from "alchemy";
import * as Output from "alchemy/Output";
import * as Config from "effect/Config";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";

import { Database } from "./src/database.ts";
import { MediaBucket } from "./src/media.ts";
import { ServerWorker } from "./src/server.ts";
import { isLocalRun, stageState } from "./src/stage.ts";
import { WebSite } from "./src/web.ts";
import { ZeroCacheBindings } from "./src/zero.ts";

export default Alchemy.Stack(
  "CSGrenade",
  {
    providers: Layer.mergeAll(
      Cloudflare.providers(),
      Neon.providers(),
      Docker.providers(),
      Alchemy.RandomProvider(),
    ),
    state: stageState,
  },
  Effect.gen(function* () {
    const { stage } = yield* Alchemy.Stack;
    const local = yield* isLocalRun;
    // The site's public origin. The Server and Zero need it before the site
    // exists, so it comes from config rather than the Website's `url`.
    const publicUrl = yield* Config.URL("BETTER_AUTH_URL");
    const appUrl = publicUrl.origin;

    const { hyperdrive, replicationUrl } = yield* Database;
    const media = yield* MediaBucket;
    const zero = yield* ZeroCacheBindings({ replicationUrl, appUrl, local });
    const ownerSetupToken = yield* Alchemy.makeRandom("OwnerSetupToken");
    const server = yield* ServerWorker({
      hyperdrive,
      media,
      zero,
      appUrl,
      ownerSetupToken,
    });
    const web = yield* WebSite({
      server,
      devPort: Number(publicUrl.port || 3000),
      name: local ? undefined : `cs-grenade-${stage}`,
    });

    return {
      url: web.url,
      setupUrl: Output.map(
        ownerSetupToken,
        (token) => `${appUrl}/setup?token=${encodeURIComponent(Redacted.value(token))}`,
      ),
    };
  }),
);

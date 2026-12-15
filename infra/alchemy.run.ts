import * as Axiom from "@alchemy.run/axiom";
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
import { Observability } from "./src/observability.ts";
import { ServerWorker } from "./src/server.ts";
import { isLocalRun, stageState } from "./src/stage.ts";
import { WebSite } from "./src/web.ts";
import { ZeroCacheBindings } from "./src/zero.ts";

export default Alchemy.Stack(
  "CSGrenade",
  {
    providers: Layer.mergeAll(
      Axiom.providers(),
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
    const publicUrl = yield* Config.URL("BETTER_AUTH_URL");
    const appUrl = publicUrl.origin;

    const telemetry = yield* Observability;
    const { hyperdrive, replicationUrl } = yield* Database;
    const media = yield* MediaBucket;
    const zero = yield* ZeroCacheBindings({ replicationUrl, appUrl });
    const ownerSetupToken = yield* Alchemy.makeRandom("OwnerSetupToken");
    const server = yield* ServerWorker({
      hyperdrive,
      media,
      zero,
      appUrl,
      ownerSetupToken,
      telemetry,
    });
    const web = yield* WebSite({
      telemetry,
      server,
      devPort: Number(publicUrl.port || 3000),
      name: local ? undefined : `cs-grenade-${stage}`,
    });

    return {
      url: web.url,
      setupUrl: Output.map(ownerSetupToken, (token) =>
        Redacted.make(`${appUrl}/setup?token=${encodeURIComponent(Redacted.value(token))}`),
      ),
    };
  }),
);

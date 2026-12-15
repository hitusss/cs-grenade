import * as Axiom from "@alchemy.run/axiom";
import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Docker from "@alchemy.run/docker";
import * as Neon from "@alchemy.run/neon";
import * as Alchemy from "alchemy";
import * as Output from "alchemy/Output";
import { Config, Effect, Layer, Redacted } from "effect";
import { FetchHttpClient } from "effect/http";

import { Database } from "./src/database.ts";
import { MediaBucket } from "./src/media.ts";
import { Observability } from "./src/observability.ts";
import { ServerWorker, serverId } from "./src/server.ts";
import { isLocalRun, stageState } from "./src/stage.ts";
import { originOf, WebSite } from "./src/web.ts";
import { ZeroCacheBindings } from "./src/zero.ts";

export default Alchemy.Stack(
  "CSGrenade",
  {
    providers: Layer.mergeAll(
      Axiom.providers(),
      Cloudflare.providers().pipe(Layer.provide(FetchHttpClient.layer)),
      Neon.providers(),
      Docker.providers(),
      Alchemy.RandomProvider(),
    ),
    state: stageState,
  },
  Effect.gen(function* () {
    const { stage } = yield* Alchemy.Stack;
    const local = yield* isLocalRun;
    const devPort = yield* Config.Port("WEB_DEV_PORT").pipe(Config.withDefault(3000));

    const telemetry = yield* Observability;
    const { hyperdrive, replicationUrl } = yield* Database;
    const media = yield* MediaBucket;

    const web = yield* WebSite({
      telemetry,
      server: yield* Cloudflare.Worker.ref(serverId),
      devPort,
      name: local ? undefined : `cs-grenade-${stage}`,
    });
    const appOrigin = web.url.pipe(Output.map(originOf));

    const zero = yield* ZeroCacheBindings({ replicationUrl, appOrigin });
    const ownerSetupToken = yield* Alchemy.makeRandom("OwnerSetupToken");
    yield* ServerWorker({
      hyperdrive,
      media,
      zero,
      appOrigin,
      ownerSetupToken,
      telemetry,
    });

    return {
      url: web.url,
      setupUrl: Output.all(appOrigin, ownerSetupToken).pipe(
        Output.map(
          ([app, token]) => `${app}/setup?token=${encodeURIComponent(Redacted.value(token))}`,
        ),
      ),
    };
  }),
);

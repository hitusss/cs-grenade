import * as Axiom from "@alchemy.run/axiom";
import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Docker from "@alchemy.run/docker";
import * as Neon from "@alchemy.run/neon";
import * as Alchemy from "alchemy";
import * as Output from "alchemy/Output";
import { Config, Effect, Layer, Option, Redacted } from "effect";
import { FetchHttpClient } from "effect/http";

import { Database } from "./src/database.ts";
import { DomainProvider, stageDomain } from "./src/domain.ts";
import { MediaBucket } from "./src/media.ts";
import { Observability } from "./src/observability.ts";
import { RegionProvider, stageRegion } from "./src/region.ts";
import { ServerWorker, serverId } from "./src/server.ts";
import { isLocalRun, stageState } from "./src/stage.ts";
import { originOf, WebSite } from "./src/web.ts";
import { ZeroCacheBindings } from "./src/zero.ts";

export default Alchemy.Stack(
  "CSGrenade",
  {
    providers: Layer.mergeAll(
      Axiom.providers(),
      Layer.provide(Cloudflare.providers(), FetchHttpClient.layer),
      Neon.providers(),
      Docker.providers(),
      Alchemy.RandomProvider(),
      RegionProvider(),
      DomainProvider,
    ),
    state: stageState,
  },
  Effect.gen(function* () {
    const { stage } = yield* Alchemy.Stack;
    const local = yield* isLocalRun;
    const developmentPort = yield* Config.withDefault(Config.Port("WEB_DEV_PORT"), 3000);

    const region = yield* stageRegion;
    const domain = yield* stageDomain;

    const telemetry = yield* Observability;
    const { hyperdrive, replicationUrl } = yield* Database({
      region: Option.map(region, ({ neonRegion }) => neonRegion),
    });
    const media = yield* MediaBucket;

    const server = yield* Cloudflare.Worker.ref(serverId);
    const web = yield* WebSite({
      telemetry,
      server,
      developmentPort,
      domain,
      workerName: local ? Option.none() : Option.some(`cs-grenade-${stage}`),
    });
    const appOrigin = Output.map(web.url, originOf);

    const zeroCacheBindings = yield* ZeroCacheBindings({
      replicationUrl,
      appOrigin,
    });
    const ownerSetupToken = yield* Alchemy.makeRandom("OwnerSetupToken");
    yield* ServerWorker({
      region: Option.map(region, ({ cloudflareRegion }) => cloudflareRegion),
      hyperdrive,
      media,
      zeroCacheBindings,
      appOrigin,
      ownerSetupToken,
      telemetry,
    });

    return {
      url: web.url,
      discordRedirectUrl: Output.map(appOrigin, (app) => `${app}/api/auth/callback/discord`),
      setupUrl: Output.map(
        Output.all(appOrigin, ownerSetupToken),
        ([app, token]) => `${app}/setup?token=${encodeURIComponent(Redacted.value(token))}`,
      ),
    };
  }),
);

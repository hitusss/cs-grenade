import type * as Output from "alchemy/Output";
import type { CloudflareRegion } from "./region.ts";
import type { ZeroCacheBindings } from "./zero.ts";

import { join } from "node:path";
import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Alchemy from "alchemy";
import { Config, Effect, Option, type Redacted } from "effect";

import { workerObservability, type ObservabilityBindings } from "./observability.ts";

export const serverId = "Server";

export const apiRequestsPerMinute = 60;

export const ServerWorker = Effect.fn("ServerWorker")(function* (props: {
  telemetry: ObservabilityBindings;
  region: Option.Option<CloudflareRegion>;
  hyperdrive: Cloudflare.Hyperdrive.Connection;
  media: Cloudflare.R2.Bucket;
  zeroCacheBindings: Effect.Success<ReturnType<typeof ZeroCacheBindings>>;
  appOrigin: Output.Output<string>;
  ownerSetupToken: Output.Output<Redacted.Redacted<string>>;
}) {
  const betterAuthSecret = yield* Alchemy.makeRandom("BetterAuthSecret");
  const discordClientId = yield* Config.String("DISCORD_CLIENT_ID");
  const discordClientSecret = yield* Config.Redacted("DISCORD_CLIENT_SECRET");

  const nearDatabase = Option.match(props.region, {
    onNone: () => ({ settings: {}, env: {} }),
    onSome: ({ worker, zeroCache }) => ({
      settings: { placement: { region: worker } },
      env: { ZERO_CACHE_REGION: zeroCache },
    }),
  });

  return yield* Cloudflare.Worker(serverId, {
    ...nearDatabase.settings,
    main: join(import.meta.dirname, "../../apps/server/src/worker.ts"),
    workersDev: false,
    crons: ["0 4 * * *"],
    observability: workerObservability,
    env: {
      ...props.telemetry,
      HYPERDRIVE: props.hyperdrive,
      MEDIA: props.media,
      API_LIMIT: Cloudflare.Workers.RateLimit("API_LIMIT", {
        namespaceId: 6102,
        simple: { limit: apiRequestsPerMinute, period: 60 },
      }),
      ...props.zeroCacheBindings,
      ...nearDatabase.env,
      APP_ORIGIN: props.appOrigin,
      BETTER_AUTH_SECRET: betterAuthSecret,
      OWNER_SETUP_TOKEN: props.ownerSetupToken,
      DISCORD_CLIENT_ID: discordClientId,
      DISCORD_CLIENT_SECRET: discordClientSecret,
    },
  });
});

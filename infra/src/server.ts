import type * as Output from "alchemy/Output";
import type { ZeroCacheBindings } from "./zero.ts";

import { join } from "node:path";
import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Alchemy from "alchemy";
import { Config, Effect, type Redacted } from "effect";

import { workerObservability, type ObservabilityBindings } from "./observability.ts";

export const serverId = "Server";

export const ServerWorker = Effect.fn("ServerWorker")(function* (props: {
  telemetry: ObservabilityBindings;
  hyperdrive: Cloudflare.Hyperdrive.Connection;
  media: Cloudflare.R2.Bucket;
  zeroCacheBindings: Effect.Success<ReturnType<typeof ZeroCacheBindings>>;
  appOrigin: Output.Output<string>;
  ownerSetupToken: Output.Output<Redacted.Redacted<string>>;
}) {
  const betterAuthSecret = yield* Alchemy.makeRandom("BetterAuthSecret");
  const discordClientId = yield* Config.String("DISCORD_CLIENT_ID");
  const discordClientSecret = yield* Config.Redacted("DISCORD_CLIENT_SECRET");

  return yield* Cloudflare.Worker(serverId, {
    main: join(import.meta.dirname, "../../apps/server/src/worker.ts"),
    workersDev: false,
    crons: ["0 4 * * *"],
    observability: workerObservability,
    env: {
      ...props.telemetry,
      HYPERDRIVE: props.hyperdrive,
      MEDIA: props.media,
      ...props.zeroCacheBindings,
      APP_ORIGIN: props.appOrigin,
      BETTER_AUTH_SECRET: betterAuthSecret,
      OWNER_SETUP_TOKEN: props.ownerSetupToken,
      DISCORD_CLIENT_ID: discordClientId,
      DISCORD_CLIENT_SECRET: discordClientSecret,
    },
  });
});

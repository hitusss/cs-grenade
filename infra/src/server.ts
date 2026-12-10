import type * as Output from "alchemy/Output";
import type * as Redacted from "effect/Redacted";
import type { ZeroCacheBindings } from "./zero.ts";

import { join } from "node:path";
import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Alchemy from "alchemy";
import * as Config from "effect/Config";
import * as Effect from "effect/Effect";

export const ServerWorker = Effect.fn("ServerWorker")(function* (props: {
  hyperdrive: Cloudflare.Hyperdrive.Connection;
  media: Cloudflare.R2.Bucket;
  zero: Effect.Success<ReturnType<typeof ZeroCacheBindings>>;
  appUrl: string;
  ownerSetupToken: Output.Output<Redacted.Redacted<string>>;
}) {
  return yield* Cloudflare.Worker("Server", {
    main: join(import.meta.dirname, "../../apps/server/src/worker.ts"),
    workersDev: false,
    // Daily, to delete media nothing uses (see `apps/server/src/features/media/clean-up.ts`).
    crons: ["0 4 * * *"],
    env: {
      HYPERDRIVE: props.hyperdrive,
      MEDIA: props.media,
      ...props.zero,
      BETTER_AUTH_URL: props.appUrl,
      BETTER_AUTH_SECRET: yield* Alchemy.makeRandom("BetterAuthSecret"),
      OWNER_SETUP_TOKEN: props.ownerSetupToken,
      DISCORD_CLIENT_ID: yield* Config.String("DISCORD_CLIENT_ID"),
      DISCORD_CLIENT_SECRET: yield* Config.Redacted("DISCORD_CLIENT_SECRET"),
    },
  });
});

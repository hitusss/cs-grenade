import type * as Input from "alchemy/Input";
import type { Redacted } from "effect";

import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Alchemy from "alchemy";
import * as Output from "alchemy/Output";
import { Effect } from "effect";

import { zeroImageName } from "@cs-grenade/server/container-settings";
import { syncMutatePath, syncQueryPath } from "@cs-grenade/server/sync-paths";

export const zeroImage = "docker.io/rocicorp/zero:1.14.0";

export const ZeroCacheBindings = Effect.fn("ZeroCacheBindings")(function* (props: {
  readonly replicationUrl: Input.Input<Redacted.Redacted<string>>;
  readonly appOrigin: Output.Output<string>;
}) {
  const adminPassword = yield* Alchemy.makeRandom("ZeroAdminPassword");
  const apiKey = yield* Alchemy.makeRandom("ZeroApiKey");

  return {
    ZERO_CACHE: Cloudflare.DurableObject("ZeroCache", {
      containers: [
        Cloudflare.Container(zeroImageName, {
          schedulingPolicy: "durable_object",
          image: zeroImage,
          observability: { logs: { enabled: true } },
        }),
      ],
    }),
    ZERO_UPSTREAM_DB: props.replicationUrl,
    ZERO_ADMIN_PASSWORD: adminPassword,
    ZERO_API_KEY: apiKey,
    ZERO_QUERY_URL: Output.map(props.appOrigin, (app) => `${app}${syncQueryPath}`),
    ZERO_MUTATE_URL: Output.map(props.appOrigin, (app) => `${app}${syncMutatePath}`),
  };
});

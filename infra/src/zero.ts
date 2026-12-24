import type * as Input from "alchemy/Input";

import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Alchemy from "alchemy";
import * as Output from "alchemy/Output";
import { Effect, type Redacted } from "effect";

export const zeroImage = "docker.io/rocicorp/zero:1.12.0";

export const ZeroCacheBindings = Effect.fn("ZeroCacheBindings")(function* (props: {
  replicationUrl: Input.Input<Redacted.Redacted<string>>;
  appOrigin: Output.Output<string>;
}) {
  const adminPassword = yield* Alchemy.makeRandom("ZeroAdminPassword");
  const apiKey = yield* Alchemy.makeRandom("ZeroApiKey");

  return {
    ZERO_CACHE: Cloudflare.DurableObject("ZeroCache", {
      containers: [
        Cloudflare.Container("ZeroImage", {
          schedulingPolicy: "durable_object",
          image: zeroImage,
        }),
      ],
    }),
    ZERO_UPSTREAM_DB: props.replicationUrl,
    ZERO_ADMIN_PASSWORD: adminPassword,
    ZERO_API_KEY: apiKey,
    ZERO_QUERY_URL: Output.map(props.appOrigin, (app) => `${app}/api/sync/query`),
    ZERO_MUTATE_URL: Output.map(props.appOrigin, (app) => `${app}/api/sync/mutate`),
  };
});

import type * as Input from "alchemy/Input";
import type * as Redacted from "effect/Redacted";

import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Alchemy from "alchemy";
import * as Effect from "effect/Effect";

export const zeroImage = "docker.io/rocicorp/zero:1.12.0";

export const ZeroCacheBindings = Effect.fn("ZeroCacheBindings")(function* (props: {
  replicationUrl: Input.Input<Redacted.Redacted<string>>;
  appUrl: string;
  local: boolean;
}) {
  const queryUrl = `${props.appUrl}/api/sync/query`;
  return {
    ZERO_CACHE: Cloudflare.Container("ZeroCache", {
      className: "ZeroCache",
      image: zeroImage,
      instanceType: "standard-1",
      maxInstances: 1,
      // `alchemy dev` forwards the host ports it finds in the container's
      // config, so zero-cache can reach Docker Postgres and the local Server.
      ...(props.local
        ? { env: { ZERO_UPSTREAM_DB: props.replicationUrl, ZERO_QUERY_URL: queryUrl } }
        : {}),
    }),
    ZERO_UPSTREAM_DB: props.replicationUrl,
    ZERO_ADMIN_PASSWORD: yield* Alchemy.makeRandom("ZeroAdminPassword"),
    ZERO_API_KEY: yield* Alchemy.makeRandom("ZeroApiKey"),
    ZERO_QUERY_URL: queryUrl,
    ZERO_MUTATE_URL: `${props.appUrl}/api/sync/mutate`,
  };
});

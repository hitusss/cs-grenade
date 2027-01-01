import { Context, Effect, Layer, ManagedRuntime } from "effect";
import { FetchHttpClient } from "effect/http";
import { HttpApiClient } from "effect/http-api";

import { ServerApi } from "@cs-grenade/contracts/api";

const browserOrigin = Effect.sync(() => window.location.origin);

export class ApiClient extends Context.Service<ApiClient, HttpApiClient.ForApi<typeof ServerApi>>()(
  "@cs-grenade/web/lib/api/ApiClient",
) {
  static readonly layer = Layer.effect(
    ApiClient,
    Effect.gen(function* () {
      const baseUrl = yield* browserOrigin;

      return yield* HttpApiClient.make(ServerApi, { baseUrl });
    }),
  );
}

export const callApi = Effect.fnUntraced(function* <A, E>(
  call: (api: ApiClient["Service"]) => Effect.Effect<A, E>,
) {
  const api = yield* ApiClient;

  return yield* call(api);
});

export const runtime = ManagedRuntime.make(Layer.provide(ApiClient.layer, FetchHttpClient.layer));

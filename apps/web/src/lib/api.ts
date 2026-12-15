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
    Effect.flatMap(browserOrigin, (baseUrl) => HttpApiClient.make(ServerApi, { baseUrl })),
  ).pipe(Layer.provide(FetchHttpClient.layer));
}

export const runtime = ManagedRuntime.make(ApiClient.layer);

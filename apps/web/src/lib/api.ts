import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as HttpApiClient from "effect/http-api/HttpApiClient";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as Layer from "effect/Layer";
import * as ManagedRuntime from "effect/ManagedRuntime";

import { ServerApi } from "@cs-grenade/contracts/api";

export class ApiClient extends Context.Service<ApiClient, HttpApiClient.ForApi<typeof ServerApi>>()(
  "@cs-grenade/web/lib/api/ApiClient",
) {
  static readonly layer = Layer.effect(
    ApiClient,
    // Suspended so `window` is read when the layer is built in the browser, not on import.
    Effect.suspend(() => HttpApiClient.make(ServerApi, { baseUrl: window.location.origin })),
  ).pipe(Layer.provide(FetchHttpClient.layer));
}

export const runtime = ManagedRuntime.make(ApiClient.layer);

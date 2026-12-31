import { Data, Effect, Option, Schema } from "effect";

import { AppOrigin } from "@/config";
import { Auth } from "@/features/auth/auth";
import { setConnectingUser } from "./connecting-user.ts";
import { recordRefusal } from "./refusal-telemetry.ts";
import { refuseSignedOut } from "./refused-socket.ts";
import { operations } from "./telemetry-names.ts";

class SyncMethodNotAllowed extends Data.TaggedError("SyncMethodNotAllowed") {}

class WebSocketUpgradeRequired extends Data.TaggedError("WebSocketUpgradeRequired") {}

class SyncOriginRejected extends Data.TaggedError("SyncOriginRejected") {}

export class SyncForwardFailed extends Schema.TaggedError<
  SyncForwardFailed,
  { readonly brand: unique symbol }
>()("SyncForwardFailed", { cause: Schema.Defect() }) {}

export const syncForwardErrors = {
  [SyncForwardFailed.identifier]: "sync",
} as const;

const connectPath = /^\/api\/sync\/v\d+\/connect$/;

interface ZeroCacheNamespace {
  getByName(
    name: string,
    options?: { locationHint?: DurableObjectLocationHint },
  ): { fetch(request: globalThis.Request, init: RequestInit): Promise<Response> };
}

interface ForwardOptions {
  readonly zeroCache: ZeroCacheNamespace;
  readonly region?: DurableObjectLocationHint | undefined;
  readonly traceparent?: string | undefined;
}

const forward = Effect.fn(operations.forward)(
  function* (request: globalThis.Request, { zeroCache, region, traceparent }: ForwardOptions) {
    if (request.method !== "GET") {
      return yield* new SyncMethodNotAllowed();
    }

    if (request.headers.get("upgrade")?.toLowerCase() !== "websocket") {
      return yield* new WebSocketUpgradeRequired();
    }

    const app = yield* AppOrigin;
    if (request.headers.get("origin") !== app.origin) {
      return yield* new SyncOriginRejected();
    }

    const auth = yield* Auth;
    const userId = yield* auth.userId(request.headers);
    if (Option.isNone(userId)) {
      yield* recordRefusal("signed_out");

      return refuseSignedOut(request);
    }

    const headers = new Headers(request.headers);
    setConnectingUser(headers, userId.value);
    if (traceparent) {
      headers.set("traceparent", traceparent);
    }

    const placement = region === undefined ? {} : { locationHint: region };

    return yield* Effect.tryPromise({
      try: (signal) =>
        zeroCache.getByName("primary", placement).fetch(request, { headers, signal }),
      catch: (cause) => new SyncForwardFailed({ cause }),
    });
  },
  Effect.catchTags({
    SyncMethodNotAllowed: () =>
      Effect.succeed(
        new Response("Sync connections require GET. Retry with a WebSocket GET request.", {
          status: 426,
        }),
      ),
    WebSocketUpgradeRequired: () =>
      Effect.succeed(
        new Response(
          "Sync requires a WebSocket connection. Retry with a WebSocket upgrade request.",
          { status: 426 },
        ),
      ),
    SyncOriginRejected: () =>
      Effect.succeed(
        new Response(
          "Sync requires the configured app origin. Open the app at its configured address and reconnect.",
          { status: 403 },
        ),
      ),
  }),
);

export const routeToZeroCache = (request: globalThis.Request, options: ForwardOptions) =>
  connectPath.test(new URL(request.url).pathname)
    ? Option.some(forward(request, options))
    : Option.none();

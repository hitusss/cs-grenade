/// <reference types="@cloudflare/workers-types" />

import { DurableObject } from "cloudflare:workers";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Schedule from "effect/Schedule";
import * as Schema from "effect/Schema";

const zeroPort = 4848;
const idleTimeoutMs = 15 * 60_000;

export class ZeroCacheError extends Schema.TaggedError<
  ZeroCacheError,
  { readonly brand: unique symbol }
>()("ZeroCacheError", {
  message: Schema.String,
  cause: Schema.optional(Schema.Defect()),
}) {}

export interface ZeroCacheBindings {
  ZERO_UPSTREAM_DB: string;
  ZERO_ADMIN_PASSWORD: string;
  ZERO_QUERY_URL: string;
  ZERO_MUTATE_URL: string;
}

export class ZeroCache extends DurableObject<ZeroCacheBindings> {
  private listening: Fiber.Fiber<void, ZeroCacheError> | undefined;

  override fetch(request: Request): Promise<Response> {
    return Effect.runPromise(this.proxy(request));
  }

  private proxy(request: Request) {
    return Effect.gen({ self: this }, function* () {
      const container = this.ctx.container;
      if (container === undefined) {
        return yield* new ZeroCacheError({
          message: "ZeroCache has no container attached",
        });
      }
      if (!container.running) {
        this.listening = undefined;
        container.start({
          // zero-cache replicates from Postgres outside Cloudflare (Neon, or Docker in dev).
          enableInternet: true,
          env: {
            ZERO_UPSTREAM_DB: this.env.ZERO_UPSTREAM_DB,
            ZERO_ADMIN_PASSWORD: this.env.ZERO_ADMIN_PASSWORD,
            ZERO_QUERY_URL: this.env.ZERO_QUERY_URL,
            ZERO_MUTATE_URL: this.env.ZERO_MUTATE_URL,
            ZERO_QUERY_FORWARD_COOKIES: "true",
            ZERO_MUTATE_FORWARD_COOKIES: "true",
            ZERO_AUTH_REQUIRE_SERVER_USER_ID: "true",
            ZERO_ALLOW_LEGACY_QUERIES: "false",
            ZERO_ENABLE_CRUD_MUTATIONS: "false",
            ZERO_APP_ID: "zero",
            ZERO_APP_PUBLICATIONS: "cs_grenade_zero",
            // The container disk is ephemeral; the replica is rebuilt on start.
            ZERO_REPLICA_FILE: "/tmp/zero.db",
            ZERO_NUM_SYNC_WORKERS: "1",
          },
        });
        yield* Effect.tryPromise({
          try: () => container.setInactivityTimeout(idleTimeoutMs),
          catch: (cause) =>
            new ZeroCacheError({
              message: "Could not set the container's idle timeout",
              cause,
            }),
        });
      }
      const port = container.getTcpPort(zeroPort);
      const listening = (this.listening ??= yield* Effect.forkDetach(waitUntilListening(port)));
      yield* Fiber.join(listening).pipe(
        Effect.tapError(() =>
          Effect.sync(() => {
            if (this.listening === listening) this.listening = undefined;
          }),
        ),
      );
      return yield* Effect.tryPromise({
        try: () => port.fetch(request.url.replace(/^https:/, "http:"), request),
        catch: (cause) => new ZeroCacheError({ message: "Could not reach zero-cache", cause }),
      });
    }).pipe(Effect.withSpan("ZeroCache.proxy"));
  }
}

/** zero-cache takes a few seconds to open its port after the container starts. */
const waitUntilListening = (port: Fetcher) =>
  Effect.tryPromise({
    try: async (signal) => {
      const response = await port.fetch("http://zero-cache/", { signal });
      await response.body?.cancel();
    },
    catch: (cause) => new ZeroCacheError({ message: "zero-cache is not listening", cause }),
  }).pipe(Effect.retry({ schedule: Schedule.spaced("500 millis"), times: 119 }));

const connectPath = /^\/api\/sync\/v\d+\/connect$/;

export const routeToZeroCache = (
  request: Request,
  zeroCache: DurableObjectNamespace<ZeroCache>,
): Promise<Response> | Response | undefined => {
  if (!connectPath.test(new URL(request.url).pathname)) return undefined;
  if (request.method !== "GET" || request.headers.get("upgrade")?.toLowerCase() !== "websocket") {
    return new Response("Expected a WebSocket upgrade", { status: 426 });
  }
  return zeroCache.getByName("primary").fetch(request);
};

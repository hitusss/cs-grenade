import type { RateLimiter } from "@cs-grenade/utils";

import { assert, describe, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { HttpRouter } from "effect/http";
import { expect, vi } from "vite-plus/test";

import { clientAddressHeader } from "@cs-grenade/utils";

import { ServerRoutes } from "@/http/router";
import { apiRateLimiter } from "./api-rate-limiter.ts";
import { unusedMediaStore } from "./unused-media-store.ts";

const send = Effect.fnUntraced(function* (path: string, limit: RateLimiter["limit"]) {
  const services = Layer.merge(unusedMediaStore, apiRateLimiter(limit));
  const app = yield* Effect.acquireRelease(
    Effect.sync(() =>
      HttpRouter.toWebHandler(ServerRoutes.pipe(HttpRouter.provideRequest(services)), {
        disableLogger: true,
      }),
    ),
    ({ dispose }) => Effect.promise(dispose),
  );
  const request = new globalThis.Request(`https://server.test${path}`, {
    headers: { [clientAddressHeader]: "2001:db8:0:1::1" },
  });
  const { status } = yield* Effect.promise(() => app.handler(request));

  return status;
});

const malformedInvite = "/api/invites/short";
const exhausted = () => Promise.resolve({ success: false });

describe("API requests over the limit", () => {
  it.effect("are refused where signed-out people can use the database", () =>
    Effect.gen(function* () {
      for (const path of [
        "/api/auth/sign-in/social",
        "/api/auth/callback/discord",
        "/api/%61uth/sign-in/social",
        malformedInvite,
        "/api/setup",
      ]) {
        const status = yield* send(path, exhausted);
        assert.strictEqual(status, 429, path);
      }
    }),
  );

  it.effect("still reach sync, media and the session check", () =>
    Effect.gen(function* () {
      const limit = vi.fn(exhausted);
      for (const path of ["/api/sync/query", "/api/media/some-id", "/api/auth/get-session"]) {
        const status = yield* send(path, limit);
        assert.notStrictEqual(status, 429, path);
      }

      expect(limit).not.toHaveBeenCalled();
    }),
  );
});

it.effect("API requests are counted by the sender's network", () =>
  Effect.gen(function* () {
    const limit = vi.fn(() => Promise.resolve({ success: true }));
    const status = yield* send(malformedInvite, limit);
    assert.strictEqual(status, 404);
    expect(limit).toHaveBeenCalledExactlyOnceWith({ key: "2001:db8:0:1::/64" });
  }),
);

it.effect("API requests still get through when the rate limiter is down", () =>
  Effect.gen(function* () {
    const status = yield* send(malformedInvite, () => Promise.reject(new Error("offline")));
    assert.strictEqual(status, 404);
  }),
);

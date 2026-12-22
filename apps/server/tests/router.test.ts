import { assert, it } from "@effect/vitest";
import { Cause, ConfigProvider, Context, Effect, Tracer } from "effect";
import { HttpMiddleware, HttpRouter } from "effect/http";
import { afterAll, describe, expect, test } from "vite-plus/test";

import { InviteNotFound } from "@cs-grenade/contracts/invites";

import { MemberAccessError } from "@/features/access/member-access";
import { ServerRoutes } from "@/http/router";
import { telemetry } from "@/observability";
import { unusedMediaStore } from "./unused-media-store.ts";

const app = HttpRouter.toWebHandler(
  ServerRoutes.pipe(HttpRouter.provideRequest(unusedMediaStore)),
  { disableLogger: true },
);

afterAll(() => app.dispose());

describe("Server HTTP", () => {
  test("telemetry distinguishes a contract 404 from an internal service failure", () => {
    const failure = new MemberAccessError({
      operation: "MemberAccess.load",
      cause: new Error("private-canary"),
    });
    expect(telemetry.expectedErrors.has(new InviteNotFound().name)).toBe(true);
    expect(telemetry.expectedErrors.has(failure.name)).toBe(false);
    expect(telemetry.errorType(Cause.fail(failure))).toBe(failure._tag);
    expect(telemetry.errorCategory(failure._tag)).toBe("database");
    expect(telemetry.errorCategory("private-canary")).toBe("internal");
  });

  test("spans named by the auth and sync packages are exported under their own names", () => {
    for (const name of ["Admission.beforeUser", "Maps.create", "Access.load"]) {
      expect(telemetry.operations.has(name)).toBe(true);
    }
  });

  it.effect("unsampled requests still get the route template and a bounded failure category", () =>
    Effect.gen(function* () {
      const request = new globalThis.Request(
        "https://server.test/api/invites/AbCdEfGhIjKlMnOpQrStUv?code=private-canary",
      );
      const span = yield* Effect.makeSpanScoped("server.fetch", { sampled: false });
      const context = Context.make(Tracer.ParentSpan, span).pipe(
        Context.add(HttpMiddleware.TracerDisabledWhen, () => true),
        Context.add(ConfigProvider.ConfigProvider, ConfigProvider.fromUnknown({})),
      );

      const response = yield* Effect.tryPromise(() => app.handler(request, context));
      assert.strictEqual(response.status, 503);
      assert.deepEqual(Object.fromEntries(span.attributes), {
        "http.route": "/api/invites/:inviteId",
        "error.type": "ConfigError",
      });
    }),
  );

  test("an invalid Invite ID returns 404 before opening a database connection", async () => {
    const response = await app.handler(
      new globalThis.Request("https://server.test/api/invites/short"),
    );
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ _tag: "InviteNotFound" });
  });

  test("GET /api/health returns JSON without authentication or dependencies", async () => {
    const response = await app.handler(new globalThis.Request("http://server.test/api/health"));

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toMatch(/^application\/json\b/);
    expect(await response.json()).toEqual({ status: "ok" });
  });
});

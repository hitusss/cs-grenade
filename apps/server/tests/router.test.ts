import * as Cause from "effect/Cause";
import * as ConfigProvider from "effect/ConfigProvider";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as HttpMiddleware from "effect/http/HttpMiddleware";
import * as HttpRouter from "effect/http/HttpRouter";
import * as Layer from "effect/Layer";
import * as Tracer from "effect/Tracer";
import { afterAll, describe, expect, test } from "vite-plus/test";

import { InviteNotFound } from "@cs-grenade/contracts/invites";

import { MemberAccessError } from "@/features/access/member-access";
import { MediaStore } from "@/features/media/media-store";
import { ServerRoutes } from "@/http/router";
import { telemetry } from "@/observability";

const app = HttpRouter.toWebHandler(
  ServerRoutes.pipe(HttpRouter.provideRequest(Layer.mock(MediaStore, {}))),
  { disableLogger: true },
);

afterAll(() => app.dispose());

describe("Server HTTP", () => {
  test("telemetry distinguishes a contract 404 from an internal service failure", () => {
    const failure = new MemberAccessError({ cause: new Error("private-canary") });
    expect(telemetry.expected.has(new InviteNotFound().name)).toBe(true);
    expect(telemetry.expected.has(failure.name)).toBe(false);
    expect(telemetry.errorType(Cause.fail(failure))).toBe(failure._tag);
    expect(telemetry.errorCategory(failure._tag)).toBe("database");
    expect(telemetry.errorCategory("private-canary")).toBe("internal");
  });

  test("unsampled requests still get the route template and a bounded failure category", async () => {
    const request = new Request(
      "https://server.test/api/invites/private-canary?code=private-canary",
    );
    const span = await Effect.runPromise(Effect.makeSpan("server.fetch", { sampled: false }));
    const context = Context.make(Tracer.ParentSpan, span).pipe(
      Context.add(HttpMiddleware.TracerDisabledWhen, () => true),
      Context.add(ConfigProvider.ConfigProvider, ConfigProvider.fromUnknown({})),
    );
    const response = await app.handler(request, context);
    expect(response.status).toBe(500);
    expect(Object.fromEntries(span.attributes)).toEqual({
      "http.route": "/api/invites/:inviteId",
      "error.type": "ConfigError",
    });
  });

  test("GET /api/health returns JSON without authentication or dependencies", async () => {
    const response = await app.handler(new Request("http://server.test/api/health"));

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toMatch(/^application\/json\b/);
    expect(await response.json()).toEqual({ status: "ok" });
  });
});

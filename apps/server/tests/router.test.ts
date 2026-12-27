import { Layer } from "effect";
import { HttpRouter } from "effect/http";
import { afterAll, describe, expect, test } from "vite-plus/test";

import { ServerRoutes } from "@/http/router";
import { unlimitedRequests } from "./api-rate-limiter.ts";
import { unusedMediaStore } from "./unused-media-store.ts";

const app = HttpRouter.toWebHandler(
  ServerRoutes.pipe(HttpRouter.provideRequest(Layer.merge(unusedMediaStore, unlimitedRequests))),
  { disableLogger: true },
);

afterAll(() => app.dispose());

describe("Server HTTP", () => {
  test("a malformed Invite link returns 404 before opening a database connection", async () => {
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

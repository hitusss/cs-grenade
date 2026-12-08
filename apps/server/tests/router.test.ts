import * as HttpRouter from "effect/http/HttpRouter";
import { afterAll, describe, expect, test } from "vite-plus/test";

import { ServerRoutes } from "../src/http/router.ts";

const app = HttpRouter.toWebHandler(ServerRoutes, { disableLogger: true });

afterAll(() => app.dispose());

describe("Server HTTP", () => {
  test("GET /api/health returns JSON without authentication or dependencies", async () => {
    const response = await app.handler(new Request("http://server.test/api/health"));

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toMatch(/^application\/json\b/);
    expect(await response.json()).toEqual({ status: "ok" });
  });
});

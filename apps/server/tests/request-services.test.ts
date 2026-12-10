import * as ConfigProvider from "effect/ConfigProvider";
import * as Context from "effect/Context";
import * as HttpRouter from "effect/http/HttpRouter";
import { afterAll, describe, expect, test, vi } from "vite-plus/test";

import { ServerRoutes } from "../src/http/router.ts";

const pools = vi.hoisted(() => ({ created: 0, ended: 0 }));

vi.mock("pg", async (importOriginal) => {
  const pg = await importOriginal<typeof import("pg")>();
  class Pool extends pg.Pool {
    constructor(config?: import("pg").PoolConfig) {
      super(config);
      pools.created++;
    }
    override end() {
      pools.ended++;
      return super.end();
    }
  }
  return { ...pg, default: { ...pg, Pool }, Pool };
});

const app = HttpRouter.toWebHandler(ServerRoutes, { disableLogger: true });

afterAll(() => app.dispose());

const env = Context.make(
  ConfigProvider.ConfigProvider,
  ConfigProvider.fromUnknown({
    DATABASE_URL: "postgres://user:password@127.0.0.1:1/unused",
    BETTER_AUTH_URL: "http://server.test",
    BETTER_AUTH_SECRET: "test-secret-that-is-long-enough-for-better-auth",
    OWNER_SETUP_TOKEN: "test-setup-token",
    ZERO_API_KEY: "test-zero-api-key",
    DISCORD_CLIENT_ID: "test-client",
    DISCORD_CLIENT_SECRET: "test-secret",
  }),
);

describe("Request services", () => {
  test("each request gets its own database pool, closed after the response", async () => {
    for (let i = 0; i < 2; i++) {
      const response = await app.handler(
        new Request("http://server.test/api/sync/query", { method: "POST", body: "[]" }),
        env,
      );
      expect(response.status).toBe(401);
    }

    expect(pools).toEqual({ created: 2, ended: 2 });
  });
});

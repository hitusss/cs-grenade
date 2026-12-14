import * as Config from "effect/Config";
import * as ConfigProvider from "effect/ConfigProvider";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as HttpRouter from "effect/http/HttpRouter";
import { afterAll, describe, expect, test, vi } from "vite-plus/test";

import { requestConfig } from "../src/config.ts";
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

const bindings = {
  AXIOM_INGEST_TOKEN: "private-canary",
  BETTER_AUTH_URL: "http://server.test",
  BETTER_AUTH_SECRET: "test-secret-that-is-long-enough-for-better-auth",
  OWNER_SETUP_TOKEN: "test-setup-token",
  ZERO_API_KEY: "test-zero-api-key",
  DISCORD_CLIENT_ID: "test-client",
  DISCORD_CLIENT_SECRET: "test-secret",
};
const config = requestConfig(bindings, "postgres://user:password@127.0.0.1:1/unused");
const env = Context.make(ConfigProvider.ConfigProvider, config);

describe("Request services", () => {
  test("the Axiom token is not available to request services", async () => {
    const token = Config.String("AXIOM_INGEST_TOKEN").pipe(Config.withDefault("absent"));
    expect(await Effect.runPromise(token.parse(config))).toBe("absent");
  });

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

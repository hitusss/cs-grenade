import { it } from "@effect/vitest";
import { Config, ConfigProvider, Context, Effect, Layer, Tracer } from "effect";
import { HttpRouter } from "effect/http";
import { afterAll, describe, expect, test, vi } from "vite-plus/test";

import { MediaId } from "@cs-grenade/contracts/media";
import { Database } from "@cs-grenade/db";

import { requestConfig } from "@/config";
import { MediaRecords } from "@/features/media/media-records";
import { MediaStore } from "@/features/media/media-store";
import { ServerRoutes } from "@/http/router";

const pools = vi.hoisted(() => ({ created: 0, ended: 0 }));
const query = vi.hoisted(() => vi.fn());

vi.mock("pg", async (importOriginal) => {
  const pg = await importOriginal<typeof import("pg")>();
  class Pool extends pg.Pool {
    constructor(config?: import("pg").PoolConfig) {
      super(config);
      pools.created++;
      this.query = query;
    }
    override end() {
      pools.ended++;
      return super.end();
    }
  }
  return { ...pg, default: { ...pg, Pool }, Pool };
});

const app = HttpRouter.toWebHandler(
  ServerRoutes.pipe(HttpRouter.provideRequest(Layer.mock(MediaStore, {}))),
  { disableLogger: true },
);

afterAll(() => app.dispose());

const bindings = {
  AXIOM_INGEST_TOKEN: "private-canary",
  APP_ORIGIN: "http://server.test",
  BETTER_AUTH_SECRET: "test-secret-that-is-long-enough-for-better-auth",
  OWNER_SETUP_TOKEN: "test-setup-token",
  ZERO_API_KEY: "test-zero-api-key",
  DISCORD_CLIENT_ID: "test-client",
  DISCORD_CLIENT_SECRET: "test-secret",
};
const config = requestConfig(bindings, "postgres://user:password@127.0.0.1:1/unused");
const env = Context.make(ConfigProvider.ConfigProvider, config);

describe("Request services", () => {
  it.effect("the Axiom token is not available to request services", () =>
    Effect.gen(function* () {
      const token = Config.String("AXIOM_INGEST_TOKEN").pipe(Config.withDefault("absent"));
      expect(yield* token).toBe("absent");
    }).pipe(Effect.provide(ConfigProvider.layer(config))),
  );

  test("each request gets its own database pool, closed after the response", async () => {
    const { created, ended } = pools;
    for (let i = 0; i < 2; i++) {
      const response = await app.handler(
        new Request("http://server.test/api/sync/query", { method: "POST", body: "[]" }),
        env,
      );
      expect(response.status).toBe(401);
    }

    expect(pools).toEqual({ created: created + 2, ended: ended + 2 });
  });

  it.effect("rejects an unknown persisted media kind as a database failure", () =>
    Effect.gen(function* () {
      const id = MediaId.make(crypto.randomUUID());
      query.mockResolvedValueOnce({ rows: [[id, "unknown", null, "2026-01-01 00:00:00", null]] });
      const records = yield* MediaRecords;
      const failure = yield* Effect.flip(records.find(id));
      expect(failure._tag).toBe("MediaRecordsError");
      expect(failure.cause).toMatchObject({ _tag: "SchemaError" });
      expect(String(failure.cause)).toContain("kind");
    }).pipe(
      Effect.provide(MediaRecords.layer.pipe(Layer.provide(Database.layer))),
      Effect.provideContext(env),
    ),
  );

  it.effect.each([
    ["/api/setup", "SetupStatusError"],
    ["/api/invites/AbCdEfGhIjKlMnOpQrStUv", "InviteLookupError"],
  ] as const)("%s reports its database failure without disclosing the cause", ([path, tag]) =>
    Effect.gen(function* () {
      query.mockRejectedValueOnce(new Error("private-canary"));
      const span = yield* Effect.makeSpanScoped("server.fetch", { sampled: false });
      const response = yield* Effect.tryPromise(() =>
        app.handler(
          new Request(`http://server.test${path}`),
          Context.add(env, Tracer.ParentSpan, span),
        ),
      );
      expect(response.status).toBe(503);
      expect(span.attributes.get("error.type")).toBe(tag);
      expect(yield* Effect.tryPromise(() => response.text())).toBe("");
    }),
  );
});

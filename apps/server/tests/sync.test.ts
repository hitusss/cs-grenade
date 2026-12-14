import { describe, expect, it } from "@effect/vitest";
import { drizzle } from "drizzle-orm/node-postgres";
import * as ConfigProvider from "effect/ConfigProvider";
import * as Effect from "effect/Effect";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as Layer from "effect/Layer";
import * as Metric from "effect/Metric";
import * as Option from "effect/Option";

import { Database } from "@cs-grenade/db";
import { relations } from "@cs-grenade/db/relations";
import { resolveAccess } from "@cs-grenade/sync";

import { MemberAccess } from "../src/features/access/member-access.ts";
import { Auth } from "../src/features/auth/auth.ts";
import { syncMutate, syncQuery } from "../src/features/sync/handlers.ts";
import { routeToZeroCache } from "../src/features/sync/zero-route.ts";

const zeroApiKey = "test-zero-api-key";

const syncRequest = (
  endpoint: "query" | "mutate",
  body: unknown,
  apiKey: string | null = zeroApiKey,
) =>
  HttpServerRequest.fromWeb(
    new Request(`http://server.test/api/sync/${endpoint}`, {
      method: "POST",
      headers: apiKey === null ? {} : { "X-Api-Key": apiKey },
      body: JSON.stringify(body),
    }),
  );

const queryRequest = (queries: ReadonlyArray<{ id: string; name: string }>) =>
  syncRequest("query", ["transform", queries.map((query) => ({ ...query, args: [] }))]);

const signedInAs = (userID: Option.Option<string>) =>
  Layer.succeed(
    Auth,
    Auth.of({
      handler: () => Promise.reject(new Error("Not used by the sync endpoints")),
      userID: () => Effect.succeed(userID),
    }),
  );

const unusedDatabase = Layer.succeed(Database, drizzle.mock({ relations }));

const memberAccess = Layer.succeed(
  MemberAccess,
  MemberAccess.of({
    load: (userID) => Effect.succeed(resolveAccess({ userID, ownerID: undefined, roles: [] })),
  }),
);

const respond = <E, R>(
  handler: Effect.Effect<HttpServerResponse.HttpServerResponse, E, R>,
  request: HttpServerRequest.HttpServerRequest,
  userID: Option.Option<string>,
) =>
  handler.pipe(
    Effect.provideService(HttpServerRequest.HttpServerRequest, request),
    Effect.provide([
      signedInAs(userID),
      unusedDatabase,
      memberAccess,
      ConfigProvider.layer(ConfigProvider.fromUnknown({ ZERO_API_KEY: zeroApiKey })),
    ]),
    Effect.map((response) => HttpServerResponse.toWeb(response)),
  );

describe("Zero query endpoint", () => {
  it.effect("asks a signed-out client to sign in again", () =>
    Effect.gen(function* () {
      const response = yield* respond(
        syncQuery,
        queryRequest([{ id: "q1", name: "lineups.all" }]),
        Option.none(),
      );

      expect(response.status).toBe(401);
    }),
  );

  it.effect("counts a malformed batch separately from individual operations", () =>
    Effect.gen(function* () {
      const registry: Metric.MetricRegistry = new Map();
      yield* respond(
        syncQuery,
        syncRequest("query", ["transform", null]),
        Option.some("user-1"),
      ).pipe(Effect.provideService(Metric.MetricRegistry, registry));
      const snapshot = yield* Metric.snapshot.pipe(
        Effect.provideService(Metric.MetricRegistry, registry),
      );
      expect(snapshot).toContainEqual(
        expect.objectContaining({
          id: "sync.batch.failures",
          state: expect.objectContaining({ count: 1 }),
        }),
      );
      expect(snapshot.map(({ id }) => id)).not.toContain("sync.operations");
      expect(snapshot.map(({ id }) => id)).not.toContain("sync.failures");
    }),
  );

  it.effect("answers for the signed-in user and reports unknown queries per query", () =>
    Effect.gen(function* () {
      const registry: Metric.MetricRegistry = new Map();
      const response = yield* respond(
        syncQuery,
        queryRequest([{ id: "q1", name: "lineups.all" }]),
        Option.some("user-1"),
      ).pipe(Effect.provideService(Metric.MetricRegistry, registry));
      const metrics = yield* Metric.snapshot.pipe(
        Effect.provideService(Metric.MetricRegistry, registry),
      );
      expect(metrics).toContainEqual(
        expect.objectContaining({
          id: "sync.operations",
          attributes: { "sync.kind": "QueryResponse" },
          state: expect.objectContaining({ count: 1 }),
        }),
      );
      expect(metrics).toContainEqual(expect.objectContaining({ id: "sync.batch.duration" }));
      expect(metrics).toContainEqual(
        expect.objectContaining({
          id: "sync.failures",
          attributes: { "sync.kind": "QueryResponse", "error.type": "app" },
          state: expect.objectContaining({ count: 1 }),
        }),
      );

      expect(response.status).toBe(200);
      expect(yield* Effect.promise(() => response.json())).toEqual({
        kind: "QueryResponse",
        // zero-cache refuses the client group if this differs from the client's userID.
        userID: "user-1",
        queries: [
          { error: "app", id: "q1", name: "lineups.all", message: "Query not found: lineups.all" },
        ],
      });
    }),
  );
});

describe("Zero mutate endpoint", () => {
  it.effect("asks a signed-out client to sign in again", () =>
    Effect.gen(function* () {
      const response = yield* respond(
        syncMutate,
        syncRequest("mutate", { clientGroupID: "cg1", mutations: [], pushVersion: 1 }),
        Option.none(),
      );

      expect(response.status).toBe(401);
    }),
  );

  it.effect("refuses a signed-in browser that calls it directly, without zero-cache's key", () =>
    Effect.gen(function* () {
      const mutation = { clientGroupID: "cg1", mutations: [], pushVersion: 1 };
      for (const apiKey of [null, "guessed-key"]) {
        const response = yield* respond(
          syncMutate,
          syncRequest("mutate", mutation, apiKey),
          Option.some("user-1"),
        );
        expect(response.status).toBe(401);
      }
    }),
  );
});

describe("Zero connections", () => {
  const connect = (origin: string) =>
    new Request("http://server.test/api/sync/v57/connect", {
      headers: { upgrade: "websocket", origin },
    });
  const zeroCache = {
    getByName: () => ({ fetch: () => Promise.resolve(new Response("connected")) }),
  } as unknown as Parameters<typeof routeToZeroCache>[1];

  it.effect("come only from the app's own origin", () =>
    Effect.gen(function* () {
      const sibling = yield* Effect.promise(async () =>
        routeToZeroCache(connect("http://evil.server.test"), zeroCache, "http://server.test"),
      );
      expect(sibling?.status).toBe(403);
      const app = yield* Effect.promise(async () =>
        routeToZeroCache(connect("http://server.test"), zeroCache, "http://server.test"),
      );
      expect(app?.status).toBe(200);
    }),
  );
});

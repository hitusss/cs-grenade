import { describe, assert, it } from "@effect/vitest";
import { drizzle } from "drizzle-orm/node-postgres";
import { Array, Effect, Layer, Option, Redacted } from "effect";
import { HttpServerRequest, HttpServerResponse } from "effect/http";

import { UserId } from "@cs-grenade/contracts/auth";
import { Database } from "@cs-grenade/db";
import { relations } from "@cs-grenade/db/relations";
import { resolveAccess } from "@cs-grenade/sync";

import { AppOrigin, ZeroApiKey } from "@/config";
import { MemberAccess } from "@/features/access/member-access";
import { Auth } from "@/features/auth/auth";
import { syncMutate, syncQuery } from "@/features/sync/handlers";
import { routeToZeroCache } from "@/features/sync/zero-route";

const zeroApiKey = "test-zero-api-key";

const syncRequest = (
  endpoint: "query" | "mutate",
  { body, apiKey = zeroApiKey }: { readonly body: unknown; readonly apiKey?: string | null },
) =>
  HttpServerRequest.fromWeb(
    new globalThis.Request(`http://server.test/api/sync/${endpoint}`, {
      method: "POST",
      headers: apiKey === null ? {} : { "X-Api-Key": apiKey },
      body: JSON.stringify(body),
    }),
  );

const queryRequest = (queries: ReadonlyArray<{ id: string; name: string }>) =>
  syncRequest("query", {
    body: ["transform", Array.map(queries, (query) => ({ ...query, args: [] }))],
  });

const signedInAs = (userID: Option.Option<string>) =>
  Layer.succeed(
    Auth,
    Auth.of({
      handler: () => Promise.reject(new Error("Not used by the sync endpoints")),
      userID: () => Effect.succeed(Option.map(userID, (id) => UserId.make(id))),
    }),
  );

const unusedDatabase = Layer.succeed(Database, drizzle.mock({ relations }));

const memberAccess = Layer.succeed(
  MemberAccess,
  MemberAccess.of({
    load: (userID) => Effect.succeed(resolveAccess({ userID, ownerID: Option.none(), roles: [] })),
  }),
);

const respond = <E, R>(
  handler: Effect.Effect<HttpServerResponse.HttpServerResponse, E, R>,
  {
    request,
    userID,
  }: {
    readonly request: HttpServerRequest.HttpServerRequest;
    readonly userID: Option.Option<string>;
  },
) =>
  handler.pipe(
    Effect.provideService(HttpServerRequest.HttpServerRequest, request),
    Effect.provide([
      signedInAs(userID),
      unusedDatabase,
      memberAccess,
      Layer.succeed(ZeroApiKey, Redacted.make(zeroApiKey)),
    ]),
    Effect.map(HttpServerResponse.toWeb),
  );

describe("Zero query endpoint", () => {
  it.effect("asks a signed-out client to sign in again", () =>
    Effect.gen(function* () {
      const response = yield* respond(syncQuery, {
        request: queryRequest([{ id: "q1", name: "lineups.all" }]),
        userID: Option.none(),
      });

      assert.strictEqual(response.status, 401);
    }),
  );

  it.effect("answers for the signed-in user and reports unknown queries per query", () =>
    Effect.gen(function* () {
      const response = yield* respond(syncQuery, {
        request: queryRequest([{ id: "q1", name: "lineups.all" }]),
        userID: Option.some("user-1"),
      });
      assert.strictEqual(response.status, 200);
      const body = yield* Effect.tryPromise(() => response.json());
      assert.deepEqual(body, {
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
      const response = yield* respond(syncMutate, {
        request: syncRequest("mutate", {
          body: { clientGroupID: "cg1", mutations: [], pushVersion: 1 },
        }),
        userID: Option.none(),
      });

      assert.strictEqual(response.status, 401);
    }),
  );

  it.effect("refuses a signed-in browser that calls it directly, without zero-cache's key", () =>
    Effect.gen(function* () {
      const mutation = { clientGroupID: "cg1", mutations: [], pushVersion: 1 };
      for (const apiKey of [null, "guessed-key"]) {
        const response = yield* respond(syncMutate, {
          request: syncRequest("mutate", { body: mutation, apiKey }),
          userID: Option.some("user-1"),
        });
        assert.strictEqual(response.status, 401);
        const body = yield* Effect.promise(() => response.text());
        assert.include(body, apiKey === null ? "key is missing" : "key does not match");
        assert.notInclude(body, zeroApiKey);
        assert.notInclude(body, "guessed-key");
      }
    }),
  );
});

describe("Zero connections", () => {
  const connect = (origin: string) =>
    new globalThis.Request("http://server.test/api/sync/v57/connect", {
      headers: { upgrade: "websocket", origin },
    });
  const zeroCache = {
    getByName: () => ({ fetch: () => Promise.resolve(new Response("connected")) }),
  };
  const forward = Effect.fnUntraced(function* (origin: string, cache = zeroCache) {
    const zeroRoute = routeToZeroCache(connect(origin), { zeroCache: cache });
    const route = yield* Effect.fromOption(zeroRoute);

    return yield* Effect.provideService(route, AppOrigin, new URL("http://server.test"));
  });

  it.effect("come only from the app's own origin", () =>
    Effect.gen(function* () {
      const sibling = yield* forward("http://evil.server.test");
      assert.strictEqual(sibling.status, 403);
      const app = yield* forward("http://server.test");
      assert.strictEqual(app.status, 200);
    }),
  );
});

import { describe, assert, it } from "@effect/vitest";
import { drizzle } from "drizzle-orm/node-postgres";
import { Array, Effect, Layer, Metric, Option, pipe, Redacted, Schema } from "effect";
import { HttpServerRequest, HttpServerResponse } from "effect/http";
import { afterEach, beforeEach, vi } from "vite-plus/test";

import { UserId } from "@cs-grenade/contracts/auth";
import { Database } from "@cs-grenade/db";
import { relations } from "@cs-grenade/db/relations";
import { postgresForSuite } from "@cs-grenade/db/testing";
import { resolveAccess } from "@cs-grenade/sync";

import { AppOrigin, ZeroApiKey } from "@/config";
import { MemberAccess } from "@/features/access/member-access";
import { Auth } from "@/features/auth/auth";
import { connectingUserOf, setConnectingUser } from "@/features/sync/connecting-user";
import { syncMutate, syncQuery } from "@/features/sync/handlers";
import { routeToZeroCache } from "@/features/sync/zero-route";
import { errorMessageSchema } from "../node_modules/@rocicorp/zero/out/zero-protocol/src/error.js";
import { socketPairs, stubWebSockets } from "./fake-web-sockets.ts";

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

const queryRequest = (
  queries: ReadonlyArray<{
    readonly id: string;
    readonly name: string;
    readonly args?: ReadonlyArray<unknown>;
  }>,
) =>
  syncRequest("query", {
    body: ["transform", Array.map(queries, (query) => ({ args: [], ...query }))],
  });

const decodeQueryResults = Schema.decodeUnknownEffect(
  Schema.Struct({
    queries: Schema.Array(
      Schema.Struct({ id: Schema.String, error: Schema.optionalKey(Schema.String) }),
    ),
  }),
);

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
    database = unusedDatabase,
  }: {
    readonly request: HttpServerRequest.HttpServerRequest;
    readonly userID: Option.Option<string>;
    readonly database?: Layer.Layer<Database>;
  },
) =>
  handler.pipe(
    Effect.provideService(HttpServerRequest.HttpServerRequest, request),
    Effect.provide([
      signedInAs(userID),
      database,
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

  const refusedIds = Effect.fnUntraced(function* (request: HttpServerRequest.HttpServerRequest) {
    const response = yield* respond(syncQuery, { request, userID: Option.some("user-1") });
    assert.strictEqual(response.status, 200);

    const body = yield* Effect.tryPromise(() => response.json());
    const { queries } = yield* decodeQueryResults(body);

    return pipe(
      queries,
      Array.filter(({ error }) => error !== undefined),
      Array.map(({ id }) => id),
    );
  });

  it.effect("refuses an oversized query and still answers the others", () =>
    Effect.gen(function* () {
      const junk = "x".repeat(1000);
      const longId = `long-id-${junk}`;

      const refused = yield* refusedIds(
        queryRequest([
          { id: "instance", name: "access.instance" },
          { id: "map", name: "maps.byId", args: [{ id: "m".repeat(64) }] },
          { id: "junk-argument", name: "access.instance", args: [junk] },
          { id: "extra-key", name: "maps.byId", args: [{ id: "mirage", junk }] },
          { id: "extra-argument", name: "maps.byId", args: [{ id: "mirage" }, junk] },
          { id: longId, name: "access.instance" },
        ]),
      );

      assert.sameMembers(refused, ["junk-argument", "extra-key", "extra-argument", longId]);
    }),
  );

  it.effect("refuses only the queries beyond the limit of one batch", () =>
    Effect.gen(function* () {
      const queries = Array.makeBy(1002, (index) => ({ id: `q${index}`, name: "access.instance" }));
      const refused = yield* refusedIds(queryRequest(queries));

      assert.sameMembers(refused, ["q1000", "q1001"]);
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

describe("Zero mutation counts", () => {
  const database = postgresForSuite();

  it.effect("counts a resent mutation as a repeat and a refused one as a failure", () =>
    Effect.gen(function* () {
      yield* Effect.tryPromise(() =>
        database().$client.query(`
          CREATE SCHEMA zero_0;
          CREATE TABLE zero_0.clients (
            "clientGroupID" text, "clientID" text, "lastMutationID" bigint,
            PRIMARY KEY ("clientGroupID", "clientID")
          );
          CREATE TABLE zero_0.mutations (
            "clientGroupID" text, "clientID" text, "mutationID" bigint, "result" json
          );
          INSERT INTO zero_0.clients VALUES ('cg1', 'reloaded', 5);
        `),
      );
      const mutation = { type: "custom", id: 1, name: "lineups.unknown", args: [], timestamp: 0 };
      const incoming = HttpServerRequest.fromWeb(
        new globalThis.Request("http://server.test/api/sync/mutate?schema=zero_0&appID=zero", {
          method: "POST",
          headers: { "X-Api-Key": zeroApiKey },
          body: JSON.stringify({
            clientGroupID: "cg1",
            mutations: [
              { ...mutation, clientID: "reloaded" },
              { ...mutation, clientID: "current" },
            ],
            pushVersion: 1,
            timestamp: 0,
            requestID: "request-1",
          }),
        }),
      );

      const response = yield* respond(syncMutate, {
        request: incoming,
        userID: Option.some("user-1"),
        database: Layer.succeed(Database, database()),
      });
      assert.strictEqual(response.status, 200);

      const snapshots = yield* Metric.snapshot;
      const counted = pipe(
        snapshots,
        Array.filter(({ id }) => id === "sync.failures" || id === "sync.repeats"),
        Array.map(({ id, attributes, state }) => ({ id, attributes, state })),
      );
      assert.sameDeepMembers(counted, [
        {
          id: "sync.repeats",
          attributes: { "sync.kind": "MutateResponse" },
          state: { count: 1, incremental: true },
        },
        {
          id: "sync.failures",
          attributes: { "sync.kind": "MutateResponse", "error.type": "app" },
          state: { count: 1, incremental: true },
        },
      ]);
    }).pipe(Effect.provideService(Metric.MetricRegistry, new globalThis.Map())),
  );
});

describe("Zero connections", () => {
  beforeEach(stubWebSockets);

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const connect = Effect.fnUntraced(function* ({
    origin = "http://server.test",
    userID = Option.some("user-1"),
  }: {
    readonly origin?: string;
    readonly userID?: Option.Option<string>;
  } = {}) {
    const fetch = vi.fn(
      async (_request: globalThis.Request, _init: RequestInit) => new Response("connected"),
    );
    const getByName = vi.fn(() => ({ fetch }));
    const request = new globalThis.Request("http://server.test/api/sync/v57/connect", {
      headers: {
        upgrade: "websocket",
        origin,
        "sec-websocket-protocol": "zero-client",
      },
    });
    setConnectingUser(request.headers, UserId.make("someone-else"));

    const route = yield* Effect.fromOption(routeToZeroCache(request, { zeroCache: { getByName } }));
    const response = yield* route.pipe(
      Effect.provideService(AppOrigin, new URL("http://server.test")),
      Effect.provide(signedInAs(userID)),
    );

    return { response, getByName, fetch };
  });

  it.effect("come only from the app's own origin", () =>
    Effect.gen(function* () {
      const sibling = yield* connect({ origin: "http://evil.server.test" });
      assert.strictEqual(sibling.response.status, 403);
      const app = yield* connect();
      assert.strictEqual(app.response.status, 200);
    }),
  );

  it.effect("are counted for the signed-in person, whatever the client claims", () =>
    Effect.gen(function* () {
      const { fetch } = yield* connect();
      const [request, init] = yield* Effect.fromOption(Array.head(fetch.mock.calls));
      const forwarded = new globalThis.Request(request, init);
      assert.deepStrictEqual(connectingUserOf(forwarded), Option.some(UserId.make("user-1")));
    }),
  );

  it.effect("tell a signed-out client to sign in again without reaching zero-cache", () =>
    Effect.gen(function* () {
      const { response, getByName } = yield* connect({ userID: Option.none() });
      assert.isEmpty(getByName.mock.calls);
      assert.strictEqual(response.status, 101);
      assert.strictEqual(response.headers.get("sec-websocket-protocol"), "zero-client");

      const { downstream } = yield* Effect.fromOption(Array.last(socketPairs));
      const sent = Array.map(downstream.send.mock.calls, ([message]) =>
        errorMessageSchema.parse(JSON.parse(message)),
      );
      assert.lengthOf(sent, 1);
      assert.strictEqual(sent[0]?.[1].kind, "Unauthorized");
      assert.strictEqual(sent[0]?.[1].origin, "server");
      assert.strictEqual(downstream.close.mock.calls[0]?.[0], 3000);
    }),
  );
});

import { describe, assert, it } from "@effect/vitest";
import { assertSome } from "@effect/vitest/utils";
import { drizzle } from "drizzle-orm/node-postgres";
import {
  Array,
  Effect,
  Layer,
  Logger,
  Metric,
  Option,
  pipe,
  Redacted,
  References,
  Schema,
} from "effect";
import { HttpServerRequest, HttpServerResponse } from "effect/http";
import { afterEach, beforeAll, beforeEach, vi } from "vite-plus/test";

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
import { messages } from "@/features/sync/telemetry-names";
import { routeToZeroCache } from "@/features/sync/zero-route";
import { socketPairs, stubWebSockets } from "./fake-web-sockets.ts";
import { zeroErrorOf } from "./zero-error.ts";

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

const signedInAs = (userId: Option.Option<string>) =>
  Layer.succeed(
    Auth,
    Auth.of({
      handler: () => Promise.reject(new Error("Not used by the sync endpoints")),
      userId: () => Effect.succeed(Option.map(userId, (id) => UserId.make(id))),
    }),
  );

const unusedDatabase = Layer.succeed(Database, drizzle.mock({ relations }));

const memberAccess = Layer.succeed(
  MemberAccess,
  MemberAccess.of({
    load: (userId) => Effect.succeed(resolveAccess({ userId, ownerId: Option.none(), roles: [] })),
  }),
);

const respond = <E, R>(
  handler: Effect.Effect<HttpServerResponse.HttpServerResponse, E, R>,
  {
    request,
    userId,
    database = unusedDatabase,
  }: {
    readonly request: HttpServerRequest.HttpServerRequest;
    readonly userId: Option.Option<string>;
    readonly database?: Layer.Layer<Database>;
  },
) =>
  handler.pipe(
    Effect.provideService(HttpServerRequest.HttpServerRequest, request),
    Effect.provide([
      signedInAs(userId),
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
        request: queryRequest([{ id: "q1", name: "grenadeLineups.unknown" }]),
        userId: Option.none(),
      });

      assert.strictEqual(response.status, 401);
    }),
  );

  it.effect("answers for the signed-in user and reports unknown queries per query", () =>
    Effect.gen(function* () {
      const response = yield* respond(syncQuery, {
        request: queryRequest([{ id: "q1", name: "grenadeLineups.unknown" }]),
        userId: Option.some("user-1"),
      });
      assert.strictEqual(response.status, 200);

      const body = yield* Effect.tryPromise(() => response.json());
      assert.deepEqual(body, {
        kind: "QueryResponse",
        // zero-cache refuses the client group if this differs from the client's userID:
        // @rocicorp/zero/out/zero-cache/src/services/view-syncer/connection-context-manager.js
        userID: "user-1",
        queries: [
          {
            error: "app",
            id: "q1",
            name: "grenadeLineups.unknown",
            message: "Query not found: grenadeLineups.unknown",
          },
        ],
      });
    }),
  );

  const refusedIds = Effect.fnUntraced(function* (request: HttpServerRequest.HttpServerRequest) {
    const response = yield* respond(syncQuery, { request, userId: Option.some("user-1") });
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

  it.effect("a query batch that can't be read is logged with its error type", () => {
    const reported: globalThis.Array<unknown> = [];
    const logs = Logger.layer([
      Logger.make(({ fiber, message }) => {
        const annotations = fiber.getRef(References.CurrentLogAnnotations);
        reported.push([globalThis.String(message), annotations["error.type"]]);
      }),
    ]);

    return Effect.gen(function* () {
      const failure = yield* Effect.flip(
        respond(syncQuery, {
          request: syncRequest("query", { body: "unreadable" }),
          userId: Option.some("user-1"),
        }),
      );

      assert.strictEqual(failure._tag, "SyncError");
      assert.deepEqual(reported, [[messages.syncFailed, "SyncError"]]);
    }).pipe(Effect.provide(logs));
  });
});

describe("Zero mutate endpoint", () => {
  it.effect("asks a signed-out client to sign in again", () =>
    Effect.gen(function* () {
      const response = yield* respond(syncMutate, {
        request: syncRequest("mutate", {
          body: { clientGroupID: "cg1", mutations: [], pushVersion: 1 },
        }),
        userId: Option.none(),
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
          userId: Option.some("user-1"),
        });
        assert.strictEqual(response.status, 401);

        const body = yield* Effect.promise(() => response.text());
        assert.include(body, apiKey === null ? "key is missing" : "key doesn't match");
        assert.notInclude(body, zeroApiKey);
        assert.notInclude(body, "guessed-key");
      }
    }),
  );
});

describe("Zero mutation telemetry", () => {
  const database = postgresForSuite();

  beforeAll(async () => {
    await database().$client.query(`
      CREATE SCHEMA zero_0;
      CREATE TABLE zero_0.clients (
        "clientGroupID" text, "clientID" text, "lastMutationID" bigint,
        PRIMARY KEY ("clientGroupID", "clientID")
      );
      CREATE TABLE zero_0.mutations (
        "clientGroupID" text, "clientID" text, "mutationID" bigint, "result" json
      );
      INSERT INTO zero_0.clients VALUES ('cg1', 'reloaded', 5);

      INSERT INTO "user" (id, name, email) VALUES ('owner', 'Owner', 'owner@test');
      INSERT INTO instance (id, owner_id) VALUES ('instance', 'owner');

      CREATE FUNCTION deadlock() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN RAISE EXCEPTION 'private-canary' USING ERRCODE = '40P01'; END $$;
      CREATE TRIGGER fail_insert BEFORE INSERT ON role
        FOR EACH ROW WHEN (NEW.name = 'fails on insert') EXECUTE FUNCTION deadlock();
      CREATE CONSTRAINT TRIGGER fail_commit AFTER INSERT ON role
        DEFERRABLE INITIALLY DEFERRED
        FOR EACH ROW WHEN (NEW.name = 'fails on commit') EXECUTE FUNCTION deadlock();
    `);
  });

  const mutateAs = Effect.fnUntraced(
    function* (
      userId: string,
      mutations: ReadonlyArray<{
        readonly clientID: string;
        readonly name: string;
        readonly args: ReadonlyArray<unknown>;
      }>,
    ) {
      const logged: string[] = [];
      const logs = Logger.layer([
        Logger.make(({ logLevel, message }) => {
          logged.push(`${logLevel}: ${globalThis.String(message)}`);
        }),
      ]);
      const response = yield* Effect.provide(
        respond(syncMutate, {
          request: HttpServerRequest.fromWeb(
            new globalThis.Request("http://server.test/api/sync/mutate?schema=zero_0&appID=zero", {
              method: "POST",
              headers: { "X-Api-Key": zeroApiKey },
              body: JSON.stringify({
                clientGroupID: "cg1",
                mutations: Array.map(mutations, (mutation) => ({
                  type: "custom",
                  id: 1,
                  timestamp: 0,
                  ...mutation,
                })),
                pushVersion: 1,
                timestamp: 0,
                requestID: "request-1",
              }),
            }),
          ),
          userId: Option.some(userId),
          database: Layer.succeed(Database, database()),
        }),
        logs,
      );
      assert.strictEqual(response.status, 200);

      const snapshots = yield* Metric.snapshot;
      const attributesOf = (metric: string) =>
        pipe(
          snapshots,
          Array.filter(({ id }) => id === metric),
          Array.map(({ attributes }) => attributes),
        );

      return { logged, attributesOf };
    },
    Effect.provideServiceEffect(
      Metric.MetricRegistry,
      Effect.sync(() => new globalThis.Map()),
    ),
  );

  const createRole = (name: string) => ({
    clientID: name,
    name: "roles.create",
    args: [{ id: "6f1c1c58-52a5-4c1e-9d0c-5a3d9f1b7e42", name }],
  });

  it.effect("a failed mutation counts as a failure, and a resent one doesn't", () =>
    Effect.gen(function* () {
      const unknown = { name: "private-canary", args: [] };
      const { attributesOf } = yield* mutateAs("owner", [
        { ...unknown, clientID: "reloaded" },
        { ...unknown, clientID: "current" },
      ]);

      assert.deepEqual(attributesOf("sync.failures"), [
        { "sync.kind": "MutateResponse", "error.type": "app" },
      ]);
      assert.deepEqual(attributesOf("sync.mutation.failures"), [
        {
          "sync.mutation": "unknown",
          "error.type": "SyncOperationError",
          operation: "Sync.lookupMutation",
        },
      ]);
    }),
  );

  it.effect("a refused mutation is counted by its reason and logs no error", () =>
    Effect.gen(function* () {
      const { logged, attributesOf } = yield* mutateAs("stranger", [createRole("refused")]);

      assert.deepEqual(attributesOf("sync.mutation.failures"), [
        {
          "sync.mutation": "roles.create",
          "error.type": "MutationRejected",
          "sync.rejection": "CannotCreateRole",
        },
      ]);
      assert.isEmpty(logged);
    }),
  );

  it.effect("a database error in a mutation is logged once with its operation and code", () =>
    Effect.gen(function* () {
      const { logged, attributesOf } = yield* mutateAs("owner", [createRole("fails on insert")]);

      assert.deepEqual(attributesOf("sync.mutation.failures"), [
        {
          "sync.mutation": "roles.create",
          "error.type": "SyncOperationError",
          operation: "Roles.insert",
          "error.code": "40P01",
        },
      ]);
      assert.deepEqual(logged, [`Error: ${messages.mutationOperationFailed}`]);
    }),
  );

  it.effect("a mutation whose transaction can't commit is logged as a failure", () =>
    Effect.gen(function* () {
      const { logged, attributesOf } = yield* mutateAs("owner", [createRole("fails on commit")]);

      assert.deepEqual(attributesOf("sync.mutation.failures"), [
        { "sync.mutation": "roles.create", "error.type": "TransactionFailed" },
      ]);
      assert.deepEqual(logged, [`Error: ${messages.mutationNotCommitted}`]);
    }),
  );
});

describe("Zero connections", () => {
  beforeEach(stubWebSockets);

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const connect = Effect.fnUntraced(function* ({
    origin = "http://server.test",
    userId = Option.some("user-1"),
  }: {
    readonly origin?: string;
    readonly userId?: Option.Option<string>;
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
      Effect.provide(signedInAs(userId)),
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
      assertSome(connectingUserOf(forwarded), UserId.make("user-1"));
    }),
  );

  it.effect("tell a signed-out client to sign in again without reaching zero-cache", () =>
    Effect.gen(function* () {
      const { response, getByName } = yield* connect({ userId: Option.none() });
      assert.isEmpty(getByName.mock.calls);
      assert.strictEqual(response.status, 101);
      assert.strictEqual(response.headers.get("sec-websocket-protocol"), "zero-client");

      const { downstream } = yield* Effect.fromOption(Array.last(socketPairs));
      const sent = Array.map(downstream.send.mock.calls, ([message]) => zeroErrorOf(message));
      assert.lengthOf(sent, 1);
      assert.strictEqual(sent[0]?.[1].kind, "Unauthorized");
      assert.strictEqual(sent[0]?.[1].origin, "server");
      assert.strictEqual(downstream.close.mock.calls[0]?.[0], 3000);
    }),
  );
});

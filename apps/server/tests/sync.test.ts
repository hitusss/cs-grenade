import { describe, expect, it } from "@effect/vitest";
import { drizzle } from "drizzle-orm/node-postgres";
import * as Effect from "effect/Effect";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";

import { Database } from "@cs-grenade/db";
import { relations } from "@cs-grenade/db/relations";

import { Auth } from "../src/features/auth/auth.ts";
import { syncMutate, syncQuery } from "../src/features/sync/handlers.ts";

const syncRequest = (endpoint: "query" | "mutate", body: unknown) =>
  HttpServerRequest.fromWeb(
    new Request(`http://server.test/api/sync/${endpoint}`, {
      method: "POST",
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

const respond = <E, R>(
  handler: Effect.Effect<HttpServerResponse.HttpServerResponse, E, R>,
  request: HttpServerRequest.HttpServerRequest,
  userID: Option.Option<string>,
) =>
  handler.pipe(
    Effect.provideService(HttpServerRequest.HttpServerRequest, request),
    Effect.provide([signedInAs(userID), unusedDatabase]),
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

  it.effect("answers for the signed-in user and reports unknown queries per query", () =>
    Effect.gen(function* () {
      const response = yield* respond(
        syncQuery,
        queryRequest([{ id: "q1", name: "lineups.all" }]),
        Option.some("user-1"),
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
});

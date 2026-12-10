import type { AnyCustomQuery } from "@rocicorp/zero";

import { mustGetQuery } from "@rocicorp/zero";
import { handleMutateRequest, handleQueryRequest } from "@rocicorp/zero/server";
import { zeroDrizzle } from "@rocicorp/zero/server/adapters/drizzle";
import * as Config from "effect/Config";
import * as Effect from "effect/Effect";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";

import { secretsMatch } from "@cs-grenade/auth";
import { Database } from "@cs-grenade/db";
import {
  queries,
  runMutationWithFreshAccess,
  schema,
  type ServerSyncContext,
} from "@cs-grenade/sync";

import { MemberAccess } from "../access/member-access.ts";
import { Auth } from "../auth/auth.ts";

export class SyncError extends Schema.TaggedError<SyncError, { readonly brand: unique symbol }>()(
  "SyncError",
  {
    cause: Schema.Defect(),
  },
) {}

class Unauthorized extends Schema.TaggedError<Unauthorized, { readonly brand: unique symbol }>()(
  "Unauthorized",
  {},
) {}

const unauthorized = HttpServerResponse.jsonUnsafe({ error: "Unauthorized" }, { status: 401 });

interface SignedInRequest {
  readonly request: Request;
  readonly userID: string;
}

const fromZeroCache = (request: Request) =>
  Effect.gen(function* () {
    const apiKey = yield* Config.Redacted("ZERO_API_KEY");
    const given = request.headers.get("x-api-key");
    if (given === null || !secretsMatch(given, Redacted.value(apiKey))) {
      return yield* new Unauthorized();
    }
  });

const signedInRequest = Effect.gen(function* () {
  const request = yield* HttpServerRequest.toWeb(yield* HttpServerRequest.HttpServerRequest);
  yield* fromZeroCache(request);
  const userID = yield* (yield* Auth).userID(request.headers);
  if (Option.isNone(userID)) return yield* new Unauthorized();
  return { request, userID: userID.value } satisfies SignedInRequest;
});

const tryZero = <A>(run: () => Promise<A>) =>
  Effect.tryPromise({ try: run, catch: (cause) => new SyncError({ cause }) });

const respondToSignedIn = <A, E, R>(
  handle: (signedIn: SignedInRequest) => Effect.Effect<A, E, R>,
) =>
  signedInRequest.pipe(
    Effect.flatMap(handle),
    Effect.flatMap((body) => HttpServerResponse.json(body)),
    Effect.catchTag("Unauthorized", () => Effect.succeed(unauthorized)),
  );

export const syncQuery = respondToSignedIn(
  Effect.fnUntraced(function* ({ request, userID }) {
    const access = yield* (yield* MemberAccess).load(userID);
    const ctx: ServerSyncContext = { location: "server", userID, access };
    return yield* tryZero(() =>
      handleQueryRequest({
        handler: (name, args) => {
          const query: AnyCustomQuery = mustGetQuery(queries, name);
          return query.fn({ args, ctx });
        },
        schema,
        request,
        userID,
      }),
    );
  }),
).pipe(Effect.withSpan("syncQuery"));

export const syncMutate = respondToSignedIn(
  Effect.fnUntraced(function* ({ request, userID }) {
    const database = yield* Database;
    return yield* tryZero(() =>
      handleMutateRequest({
        dbProvider: zeroDrizzle(schema, database),
        handler: (transact) =>
          transact((tx, name, args) => runMutationWithFreshAccess(tx, userID, name, args)),
        request,
        userID,
      }),
    );
  }),
).pipe(Effect.withSpan("syncMutate"));

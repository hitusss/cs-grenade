import type { AnyCustomQuery, Mutator, ReadonlyJSONValue } from "@rocicorp/zero";

import { mustGetMutator, mustGetQuery } from "@rocicorp/zero";
import { handleMutateRequest, handleQueryRequest } from "@rocicorp/zero/server";
import { zeroDrizzle } from "@rocicorp/zero/server/adapters/drizzle";
import * as Effect from "effect/Effect";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { Database } from "@cs-grenade/db";
import { mutators, queries, schema, type SyncContext, type SyncSchema } from "@cs-grenade/sync";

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
  readonly ctx: SyncContext;
}

const signedInRequest = Effect.gen(function* () {
  const request = yield* HttpServerRequest.toWeb(yield* HttpServerRequest.HttpServerRequest);
  const userID = yield* (yield* Auth).userID(request.headers);
  if (Option.isNone(userID)) return yield* new Unauthorized();
  return { request, userID: userID.value, ctx: { userID: userID.value } } satisfies SignedInRequest;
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

export const syncQuery = respondToSignedIn(({ request, userID, ctx }) =>
  tryZero(() =>
    handleQueryRequest({
      handler: (name, args) => {
        // Typed generally: the lookup's own type is `never` while `queries` is empty.
        const query: AnyCustomQuery = mustGetQuery(queries, name);
        return query.fn({ args, ctx });
      },
      schema,
      request,
      userID,
    }),
  ),
).pipe(Effect.withSpan("syncQuery"));

export const syncMutate = respondToSignedIn(
  Effect.fnUntraced(function* ({ request, userID, ctx }) {
    const database = yield* Database;
    return yield* tryZero(() =>
      handleMutateRequest({
        dbProvider: zeroDrizzle(schema, database),
        handler: (transact) =>
          transact((tx, name, args) => {
            // Typed generally: the lookup's own type is `never` while `mutators` is empty.
            const mutator: Mutator<ReadonlyJSONValue | undefined, SyncSchema, SyncContext> =
              mustGetMutator(mutators, name);
            return mutator.fn({ args, tx, ctx });
          }),
        request,
        userID,
      }),
    );
  }),
).pipe(Effect.withSpan("syncMutate"));

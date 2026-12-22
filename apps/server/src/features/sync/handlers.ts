import type { UserId } from "@cs-grenade/contracts/auth";

import { Data, Effect, Option, Redacted } from "effect";
import { HttpServerRequest, HttpServerResponse } from "effect/http";

import { secretsMatch } from "@cs-grenade/auth";

import { ZeroApiKey } from "@/config";
import { Auth } from "@/features/auth/auth";
import { mutateBatch, queryBatch } from "./zero-adapter.ts";

const unauthorized = (error: string) => HttpServerResponse.jsonUnsafe({ error }, { status: 401 });

class MissingSyncKey extends Data.TaggedError("MissingSyncKey") {}
class InvalidSyncKey extends Data.TaggedError("InvalidSyncKey") {}
class SyncSessionMissing extends Data.TaggedError("SyncSessionMissing") {}

const signedInRequest = Effect.fnUntraced(function* () {
  const incoming = yield* HttpServerRequest.HttpServerRequest;
  const request = yield* HttpServerRequest.toWeb(incoming);
  const apiKey = yield* ZeroApiKey;
  const given = request.headers.get("x-api-key");
  if (given === null) return yield* new MissingSyncKey();
  if (!secretsMatch(given, Redacted.value(apiKey))) {
    return yield* new InvalidSyncKey();
  }

  const auth = yield* Auth;
  const userID = yield* auth.userID(request.headers);
  if (Option.isNone(userID)) {
    return yield* new SyncSessionMissing();
  }

  return { request, userID: userID.value };
});

const respondToSignedIn = <A, E, R>(
  handle: (request: Request, userID: UserId) => Effect.Effect<A, E, R>,
) =>
  Effect.gen(function* () {
    const input = yield* signedInRequest().pipe(
      Effect.catchTags({
        MissingSyncKey: () =>
          Effect.succeed(
            unauthorized(
              "Sync failed because the zero-cache API key is missing. Configure zero-cache to send ZERO_API_KEY and reconnect.",
            ),
          ),
        InvalidSyncKey: () =>
          Effect.succeed(
            unauthorized(
              "Sync failed because the zero-cache API key does not match. Set the same ZERO_API_KEY on zero-cache and the server, then reconnect.",
            ),
          ),
        SyncSessionMissing: () =>
          Effect.succeed(
            unauthorized(
              "Sync failed because there is no signed-in session. Sign in again and reconnect.",
            ),
          ),
      }),
    );
    if (HttpServerResponse.isHttpServerResponse(input)) return input;
    const result = yield* handle(input.request, input.userID);
    return yield* HttpServerResponse.json(result);
  });

export const syncQuery = respondToSignedIn(queryBatch);
export const syncMutate = respondToSignedIn(mutateBatch);

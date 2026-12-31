import type { UserId } from "@cs-grenade/contracts/auth";

import { Effect, Option, Redacted } from "effect";
import { HttpServerRequest, HttpServerResponse } from "effect/http";

import { secretsMatch } from "@cs-grenade/auth";

import { ZeroApiKey } from "@/config";
import { Auth } from "@/features/auth/auth";
import { signedOutMessage } from "./signed-out-message.ts";
import { mutateBatch, queryBatch } from "./zero-adapter.ts";

const unauthorized = (error: string) => HttpServerResponse.jsonUnsafe({ error }, { status: 401 });

const respondToSignedIn = <A, E, R>(
  handle: (request: globalThis.Request, userId: UserId) => Effect.Effect<A, E, R>,
) =>
  Effect.gen(function* () {
    const incoming = yield* HttpServerRequest.HttpServerRequest;
    const request = yield* HttpServerRequest.toWeb(incoming);
    const apiKey = yield* ZeroApiKey;
    const given = request.headers.get("x-api-key");
    if (given === null) {
      return unauthorized(
        "Sync failed because the zero-cache API key is missing. Configure zero-cache to send ZERO_API_KEY and reconnect.",
      );
    }

    if (!secretsMatch({ given, expected: Redacted.value(apiKey) })) {
      return unauthorized(
        "Sync failed because the zero-cache API key doesn't match. Set the same ZERO_API_KEY on zero-cache and the server, then reconnect.",
      );
    }

    const auth = yield* Auth;
    const userId = yield* auth.userId(request.headers);
    if (Option.isNone(userId)) {
      return unauthorized(signedOutMessage);
    }

    const result = yield* handle(request, userId.value);

    return yield* HttpServerResponse.json(result);
  });

export const syncQuery = respondToSignedIn(queryBatch);
export const syncMutate = respondToSignedIn(mutateBatch);

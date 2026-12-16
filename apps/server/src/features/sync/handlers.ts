import type { UserId } from "@cs-grenade/contracts/auth";

import { Effect, Option, Redacted } from "effect";
import { HttpServerRequest, HttpServerResponse } from "effect/http";

import { secretsMatch } from "@cs-grenade/auth";

import { ZeroApiKey } from "@/config";
import { Auth } from "@/features/auth/auth";
import { mutateBatch, queryBatch } from "./zero-adapter.ts";

const unauthorized = HttpServerResponse.jsonUnsafe({ error: "Unauthorized" }, { status: 401 });

const respondToSignedIn = <A, E, R>(
  handle: (request: Request, userID: UserId) => Effect.Effect<A, E, R>,
) =>
  Effect.gen(function* () {
    const request = yield* HttpServerRequest.toWeb(yield* HttpServerRequest.HttpServerRequest);
    const apiKey = yield* ZeroApiKey;
    const given = request.headers.get("x-api-key");
    if (given === null || !secretsMatch(given, Redacted.value(apiKey))) return unauthorized;
    const userID = yield* (yield* Auth).userID(request.headers);
    if (Option.isNone(userID)) return unauthorized;
    return yield* HttpServerResponse.json(yield* handle(request, userID.value));
  });

export const syncQuery = respondToSignedIn(queryBatch);
export const syncMutate = respondToSignedIn(mutateBatch);

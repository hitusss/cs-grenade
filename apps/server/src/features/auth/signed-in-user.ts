import type { HttpServerRequest } from "effect/http";

import { Effect, Option } from "effect";

import { SignInRequired } from "@cs-grenade/contracts/auth";

import { Auth } from "./auth.ts";
import { operations } from "./telemetry-names.ts";

export const signedInUser = Effect.fn(operations.signedInUser)(function* (
  request: HttpServerRequest.HttpServerRequest,
) {
  const auth = yield* Auth;
  const userID = yield* auth.userID(new Headers(request.headers));
  if (Option.isNone(userID)) {
    return yield* new SignInRequired();
  }

  return userID.value;
});

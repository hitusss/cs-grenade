import type { HttpServerRequest } from "effect/http";

import { Effect, Option } from "effect";

import { SignInRequired } from "@cs-grenade/contracts/auth";

import { Auth } from "./auth.ts";
import { operations } from "./telemetry-names.ts";

export const signedInUser = Effect.fn(operations.signedInUser)(function* (
  request: HttpServerRequest.HttpServerRequest,
) {
  const auth = yield* Auth;
  const userId = yield* auth.userId(new Headers(request.headers));
  if (Option.isNone(userId)) {
    return yield* new SignInRequired();
  }

  return userId.value;
});

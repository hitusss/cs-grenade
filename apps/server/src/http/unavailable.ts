import { Effect } from "effect";
import { HttpServerResponse } from "effect/http";
import { HttpApiError } from "effect/http-api";

import { requestFields } from "@cs-grenade/observability";

const recordFailure = (failure: { readonly _tag: string }) =>
  Effect.annotateCurrentSpan(requestFields.errorType, failure._tag);

export const unavailable = (failure: { readonly _tag: string }) =>
  recordFailure(failure).pipe(Effect.andThen(Effect.fail(new HttpApiError.ServiceUnavailable({}))));

export const unavailableResponse = (failure: { readonly _tag: string }) =>
  recordFailure(failure).pipe(Effect.as(HttpServerResponse.empty({ status: 503 })));

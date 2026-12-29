import type { failureMessages } from "@/telemetry-names";

import { Effect } from "effect";
import { HttpServerResponse } from "effect/http";
import { HttpApiError } from "effect/http-api";

import { requestFields } from "@cs-grenade/observability";
import { errorCodeAttributesOf } from "@cs-grenade/observability/error-code";

interface ServiceFailure {
  readonly _tag: keyof typeof failureMessages;
}

const recordFailure = (failure: ServiceFailure) =>
  Effect.annotateCurrentSpan({
    [requestFields.errorType]: failure._tag,
    ...errorCodeAttributesOf(failure),
  });

export const unavailable = (failure: ServiceFailure) =>
  Effect.andThen(recordFailure(failure), Effect.fail(new HttpApiError.ServiceUnavailable({})));

export const unavailableResponse = (failure: ServiceFailure) =>
  Effect.as(recordFailure(failure), HttpServerResponse.empty({ status: 503 }));

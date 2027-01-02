import type { failureMessages } from "@/telemetry-names";

import { Effect } from "effect";
import { HttpServerResponse } from "effect/http";

import { ServiceUnavailable } from "@cs-grenade/contracts/service-unavailable";
import { failureAttributesOf } from "@cs-grenade/observability/policy";

interface ServiceFailure {
  readonly _tag: keyof typeof failureMessages;
}

const recordFailure = (failure: ServiceFailure) =>
  Effect.annotateCurrentSpan(failureAttributesOf(failure));

export const unavailable = Effect.fnUntraced(function* (failure: ServiceFailure) {
  yield* recordFailure(failure);
  const { traceId } = yield* Effect.orDie(Effect.currentSpan);

  return yield* new ServiceUnavailable({ traceId });
});

export const unavailableResponse = (failure: ServiceFailure) =>
  Effect.as(recordFailure(failure), HttpServerResponse.empty({ status: 503 }));

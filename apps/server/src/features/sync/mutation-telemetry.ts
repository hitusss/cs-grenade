import type { MutateResponse } from "@rocicorp/zero/server";

import { InputValidationError } from "@rocicorp/zero";
import { Cause, Effect, Metric, Option } from "effect";

import { crashAttributesOf } from "@cs-grenade/observability/crash";
import { operationField } from "@cs-grenade/observability/dependency";
import { errorCodeAttributesOf } from "@cs-grenade/observability/error-code";
import { failureAttributesOf, requestFields } from "@cs-grenade/observability/policy";
import { MutationRejected, mutatorNameOf, SyncOperationError } from "@cs-grenade/sync";

import { isLostRace } from "./is-lost-race.ts";
import { fields, messages, metrics } from "./telemetry-names.ts";

type MutationResult = Extract<
  MutateResponse,
  { mutations: unknown }
>["mutations"][number]["result"];

const mutationFailures = Metric.counter(metrics.mutationFailures, { incremental: true });

interface MutationFailure {
  readonly attributes: globalThis.Record<string, string>;
  readonly details: globalThis.Record<string, string>;
  readonly logged: Option.Option<string>;
}

const failureOf = (error: unknown): MutationFailure => {
  if (error instanceof MutationRejected) {
    return {
      attributes: {
        [requestFields.errorType]: MutationRejected.identifier,
        [fields.rejection]: error.reason._tag,
      },
      details: {},
      logged: Option.none(),
    };
  } else if (error instanceof InputValidationError) {
    return {
      attributes: { [requestFields.errorType]: "InputValidationError" },
      details: {},
      logged: Option.none(),
    };
  } else if (error instanceof SyncOperationError) {
    return {
      attributes: {
        ...failureAttributesOf(error),
        [operationField]: error.operation,
      },
      details: {},
      logged: Option.some(messages.mutationOperationFailed),
    };
  } else {
    return {
      attributes: { [requestFields.errorType]: "internal", ...errorCodeAttributesOf(error) },
      details: crashAttributesOf(error),
      logged: Option.some(messages.mutationDefect),
    };
  }
};

const transactionFailure: MutationFailure = {
  attributes: { [requestFields.errorType]: "TransactionFailed" },
  details: {},
  logged: Option.some(messages.mutationNotCommitted),
};

export const mutationTelemetry = (name: string) => {
  const mutation = { [fields.mutation]: Option.getOrElse(mutatorNameOf(name), () => "unknown") };
  let recorded = false;
  let lastLostRace = Option.none<MutationFailure>();

  const record = Effect.fnUntraced(function* (failure: MutationFailure) {
    recorded = true;
    const attributes = { ...mutation, ...failure.attributes };
    yield* Metric.update(Metric.withAttributes(mutationFailures, attributes), 1);

    const recordedDetails = { ...attributes, ...failure.details };
    yield* Effect.annotateCurrentSpan(recordedDetails);
    if (Option.isSome(failure.logged)) {
      yield* Effect.annotateLogs(Effect.logError(failure.logged.value), recordedDetails);
    }
  });

  const recordCause = Effect.fnUntraced(function* (cause: Cause.Cause<unknown>) {
    if (Cause.hasInterruptsOnly(cause)) {
      return;
    }

    const error = Cause.squash(cause);
    const failure = failureOf(error);
    if (isLostRace(error)) {
      lastLostRace = Option.some(failure);
    } else {
      yield* record(failure);
    }
  });

  return {
    observe: <A, E, R>(run: Effect.Effect<A, E, R>) => Effect.tapCause(run, recordCause),
    // Zero reports how its retries and the COMMIT ended only through the result:
    // @rocicorp/zero/out/zero-server/src/process-mutations.js
    checkResult: Effect.fnUntraced(function* (result: MutationResult) {
      if (recorded || !("error" in result) || result.error !== "app") {
        return;
      }

      yield* record(Option.getOrElse(lastLostRace, () => transactionFailure));
    }),
  };
};

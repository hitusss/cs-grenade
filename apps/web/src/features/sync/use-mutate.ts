import type { SyncContext, SyncSchema } from "@cs-grenade/sync";
import type {
  MutateRequest,
  MutatorResult,
  MutatorResultDetails,
  ReadonlyJSONValue,
} from "@rocicorp/zero";

import { useZero } from "@rocicorp/zero/react";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { useCallback, useState } from "react";

export type SyncMutate = <TInput extends ReadonlyJSONValue | undefined>(
  request: MutateRequest<TInput, SyncSchema, SyncContext, unknown>,
) => void;

const confirmedByServer = Symbol("confirmedByServer");

export interface ServerOutcome {
  readonly [confirmedByServer]: true;
  readonly refused: string | undefined;
}

const outcome = (refused: string | undefined): ServerOutcome => ({
  [confirmedByServer]: true,
  refused,
});

export type SyncMutateConfirmed = <TInput extends ReadonlyJSONValue | undefined>(
  request: MutateRequest<TInput, SyncSchema, SyncContext, unknown>,
) => Promise<ServerOutcome>;

class MutationFailed extends Schema.TaggedError<
  MutationFailed,
  { readonly brand: unique symbol }
>()("MutationFailed", { message: Schema.String, cause: Schema.Defect() }) {}

const mutationFailed = (cause: unknown) =>
  new MutationFailed({ message: "Could not save changes. Try again.", cause });

const checkResult = Effect.fnUntraced(function* (result: Promise<MutatorResultDetails>) {
  const details = yield* Effect.tryPromise({ try: () => result, catch: mutationFailed });
  if (details.type === "error")
    return yield* new MutationFailed({ message: details.error.message, cause: details.error });
});

const submitMutation = Effect.fn("Sync.mutate")(function* (submit: () => MutatorResult) {
  const result = yield* Effect.try({ try: submit, catch: mutationFailed });
  yield* Effect.all([checkResult(result.client), checkResult(result.server)], {
    concurrency: "unbounded",
  });
});

export function useMutate() {
  const zero = useZero<SyncSchema, undefined, SyncContext>();
  const [error, setError] = useState<string>();

  const run = useCallback(
    <TInput extends ReadonlyJSONValue | undefined>(
      request: MutateRequest<TInput, SyncSchema, SyncContext, unknown>,
    ) => {
      setError(undefined);
      return Effect.runPromise(
        submitMutation(() => zero.mutate(request)).pipe(
          Effect.match({
            onSuccess: () => outcome(undefined),
            onFailure: (failure) => {
              setError(failure.message);
              return outcome(failure.message);
            },
          }),
        ),
      );
    },
    [zero],
  );

  const mutate = useCallback<SyncMutate>(
    (request) => {
      void run(request);
    },
    [run],
  );

  return { mutate, mutateConfirmed: run, error };
}

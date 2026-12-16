import type { SyncContext, SyncSchema } from "@cs-grenade/sync";
import type { MutateRequest, ReadonlyJSONValue } from "@rocicorp/zero";

import { useZero } from "@rocicorp/zero/react";
import { Effect } from "effect";
import { useCallback, useState } from "react";

import { submitMutation } from "./mutation";

export type SyncMutate = <TInput extends ReadonlyJSONValue | undefined>(
  request: MutateRequest<TInput, SyncSchema, SyncContext, unknown>,
) => void;

export function useMutate() {
  const zero = useZero<SyncSchema, undefined, SyncContext>();
  const [error, setError] = useState<string>();

  const mutateConfirmed = useCallback(
    <TInput extends ReadonlyJSONValue | undefined>(
      request: MutateRequest<TInput, SyncSchema, SyncContext, unknown>,
    ) =>
      submitMutation(() => {
        setError(undefined);
        return zero.mutate(request);
      }).pipe(Effect.tapError((failure) => Effect.sync(() => setError(failure.message)))),
    [zero],
  );

  const mutate = useCallback<SyncMutate>(
    (request) => {
      Effect.runFork(Effect.ignore(mutateConfirmed(request)));
    },
    [mutateConfirmed],
  );

  return { mutate, mutateConfirmed, error };
}

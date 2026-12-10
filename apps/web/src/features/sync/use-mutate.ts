import type { SyncContext, SyncSchema } from "@cs-grenade/sync";
import type { MutateRequest, ReadonlyJSONValue } from "@rocicorp/zero";

import { useZero } from "@rocicorp/zero/react";
import { useCallback, useState } from "react";

export type SyncMutate = <TInput extends ReadonlyJSONValue | undefined>(
  request: MutateRequest<TInput, SyncSchema, SyncContext, unknown>,
) => void;

export function useMutate() {
  const zero = useZero<SyncSchema, undefined, SyncContext>();
  const [error, setError] = useState<string>();

  const mutate = useCallback<SyncMutate>(
    (request) => {
      setError(undefined);
      const result = zero.mutate(request);
      const report = (details: Awaited<typeof result.client>) => {
        if (details.type === "error") setError(details.error.message);
      };
      void result.client.then(report);
      void result.server.then(report);
    },
    [zero],
  );

  return { mutate, error };
}

import type { SyncContext, SyncSchema } from "@cs-grenade/sync";
import type { MutateRequest, ReadonlyJSONValue } from "@rocicorp/zero";

import { useZero } from "@rocicorp/zero/react";
import { useCallback, useState } from "react";

export type SyncMutate = <TInput extends ReadonlyJSONValue | undefined>(
  request: MutateRequest<TInput, SyncSchema, SyncContext, unknown>,
) => void;

/**
 * Like `SyncMutate`, but resolves once the change is applied locally, to the
 * error message if the mutator refused it. A later refusal by the server still
 * shows up as `error`.
 */
export type SyncMutateChecked = <TInput extends ReadonlyJSONValue | undefined>(
  request: MutateRequest<TInput, SyncSchema, SyncContext, unknown>,
) => Promise<string | undefined>;

/**
 * Like `SyncMutateChecked`, but resolves only once the server has applied the change too.
 * For changes the page must not move on from until they're sure, such as deleting what
 * it shows.
 */
export type SyncMutateConfirmed = SyncMutateChecked;

export function useMutate() {
  const zero = useZero<SyncSchema, undefined, SyncContext>();
  const [error, setError] = useState<string>();

  const run = useCallback(
    <TInput extends ReadonlyJSONValue | undefined>(
      request: MutateRequest<TInput, SyncSchema, SyncContext, unknown>,
    ) => {
      setError(undefined);
      const result = zero.mutate(request);
      const report = (details: Awaited<typeof result.client>) => {
        if (details.type === "error") setError(details.error.message);
      };
      void result.server.then(report);
      return result;
    },
    [zero],
  );

  const mutate = useCallback<SyncMutate>(
    (request) => {
      void run(request).client.then((details) => {
        if (details.type === "error") setError(details.error.message);
      });
    },
    [run],
  );

  const mutateChecked = useCallback<SyncMutateChecked>(
    async (request) => {
      const details = await run(request).client;
      return details.type === "error" ? details.error.message : undefined;
    },
    [run],
  );

  const mutateConfirmed = useCallback<SyncMutateConfirmed>(
    async (request) => {
      const result = run(request);
      const client = await result.client;
      if (client.type === "error") {
        setError(client.error.message);
        return client.error.message;
      }
      const server = await result.server;
      return server.type === "error" ? server.error.message : undefined;
    },
    [run],
  );

  return { mutate, mutateChecked, mutateConfirmed, error };
}

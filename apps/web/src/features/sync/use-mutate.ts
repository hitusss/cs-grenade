import type { SyncContext, SyncSchema } from "@cs-grenade/sync";
import type { MutateRequest, ReadonlyJSONValue } from "@rocicorp/zero";

import { useZero } from "@rocicorp/zero/react";
import { useCallback, useState } from "react";

export type SyncMutate = <TInput extends ReadonlyJSONValue | undefined>(
  request: MutateRequest<TInput, SyncSchema, SyncContext, unknown>,
) => void;

declare const confirmedByServer: unique symbol;

export interface ServerOutcome {
  readonly [confirmedByServer]: true;
  readonly refused: string | undefined;
}

const outcome = (refused: string | undefined) => ({ refused }) as ServerOutcome;

export type SyncMutateConfirmed = <TInput extends ReadonlyJSONValue | undefined>(
  request: MutateRequest<TInput, SyncSchema, SyncContext, unknown>,
) => Promise<ServerOutcome>;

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

  const mutateConfirmed = useCallback<SyncMutateConfirmed>(
    async (request) => {
      const result = run(request);
      const client = await result.client;
      if (client.type === "error") {
        setError(client.error.message);
        return outcome(client.error.message);
      }
      const server = await result.server;
      return outcome(server.type === "error" ? server.error.message : undefined);
    },
    [run],
  );

  return { mutate, mutateConfirmed, error };
}

import type { SyncContext, SyncSchema } from "@cs-grenade/sync";

import { useZero } from "@rocicorp/zero/react";
import { Effect } from "effect";
import { useCallback, useState } from "react";

import { useLifetime } from "@/hooks/use-lifetime";
import { submitFailed, submitIdle, type SubmitStatus } from "@/lib/submit-status";
import {
  runMutation,
  type MutationWorkflow,
  type SubmitMutation,
  type SyncRequest,
} from "./mutation";
import { mutationErrorMessage } from "./mutation-message";

export type SyncMutate = SyncRequest<void>;

export function useMutate() {
  const zero = useZero<SyncSchema, undefined, SyncContext>();
  const [status, setStatus] = useState<SubmitStatus>(submitIdle);
  const lifetime = useLifetime();

  const runWorkflow = useCallback(
    (workflow: MutationWorkflow) =>
      Effect.suspend(() => {
        const signal = lifetime.current;
        if (!signal) {
          return Effect.interrupt;
        }

        setStatus(submitIdle);

        return Effect.tapError(
          runMutation(workflow, (request) => zero.mutate(request)),
          (failure) =>
            Effect.sync(() => {
              if (!signal.aborted) {
                setStatus(submitFailed(mutationErrorMessage(failure)));
              }
            }),
        );
      }),
    [zero, lifetime],
  );

  const optimistic = useCallback(
    (workflow: MutationWorkflow) => {
      const signal = lifetime.current;
      if (signal) {
        Effect.runFork(Effect.result(runWorkflow(workflow)), { signal });
      }
    },
    [runWorkflow, lifetime],
  );

  const mutateConfirmed = useCallback<SubmitMutation>(
    (request) => runWorkflow((submit) => submit(request)),
    [runWorkflow],
  );

  const mutate = useCallback<SyncMutate>(
    (request) => optimistic((submit) => submit(request)),
    [optimistic],
  );

  return { mutate, mutateConfirmed, optimistic, status };
}

import type { SyncContext, SyncSchema } from "@cs-grenade/sync";

import { useZero } from "@rocicorp/zero/react";
import { Effect } from "effect";
import { useCallback, useEffect, useRef, useState } from "react";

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
  const lifetime = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    lifetime.current = controller;

    return () => {
      lifetime.current = null;
      controller.abort();
    };
  }, []);

  const runWorkflow = useCallback(
    (workflow: MutationWorkflow) =>
      Effect.suspend(() => {
        const controller = lifetime.current;
        if (!controller) {
          return Effect.interrupt;
        }

        setStatus(submitIdle);

        return Effect.tapError(
          runMutation(workflow, (request) => zero.mutate(request)),
          (failure) =>
            Effect.sync(() => {
              if (!controller.signal.aborted) {
                setStatus(submitFailed(mutationErrorMessage(failure)));
              }
            }),
        );
      }),
    [zero],
  );

  const optimistic = useCallback(
    (workflow: MutationWorkflow) => {
      const controller = lifetime.current;
      if (controller) {
        Effect.runFork(Effect.result(runWorkflow(workflow)), { signal: controller.signal });
      }
    },
    [runWorkflow],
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

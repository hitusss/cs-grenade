import type { SyncContext, SyncSchema } from "@cs-grenade/sync";

import { useZero } from "@rocicorp/zero/react";
import { Effect } from "effect";
import { useCallback, useEffect, useRef, useState } from "react";

import {
  runMutation,
  type MutationWorkflow,
  type SubmitMutation,
  type SyncRequest,
} from "./mutation";

export type SyncMutate = SyncRequest<void>;

export function useMutate() {
  const zero = useZero<SyncSchema, undefined, SyncContext>();
  const [error, setError] = useState<string>();
  const lifetime = useRef<AbortController | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    lifetime.current = controller;
    return () => {
      lifetime.current = null;
      controller.abort();
    };
  }, []);

  const run = useCallback(
    (workflow: MutationWorkflow) =>
      Effect.suspend(() => {
        const controller = lifetime.current;
        if (!controller) return Effect.interrupt;
        setError(undefined);
        return runMutation(workflow, (request) => zero.mutate(request)).pipe(
          Effect.tapError((failure) =>
            Effect.sync(() => {
              if (!controller.signal.aborted) setError(failure.message);
            }),
          ),
        );
      }),
    [zero],
  );

  const optimistic = useCallback(
    (workflow: MutationWorkflow) => {
      const controller = lifetime.current;
      if (controller) Effect.runFork(Effect.result(run(workflow)), { signal: controller.signal });
    },
    [run],
  );

  const mutateConfirmed = useCallback<SubmitMutation>(
    (request) => run((submit) => submit(request)),
    [run],
  );
  const mutate = useCallback<SyncMutate>(
    (request) => optimistic((submit) => submit(request)),
    [optimistic],
  );
  return { mutate, mutateConfirmed, optimistic, error };
}

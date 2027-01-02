import type { SyncContext, SyncSchema } from "@cs-grenade/sync";
import type { MutationWorkflow } from "./mutation";
import type { SubmitStatus } from "@/lib/submit-status";

import { useZero } from "@rocicorp/zero/react";
import { Effect } from "effect";
import { useCallback, useState } from "react";

import { useLifetime } from "@/hooks/use-lifetime";
import { submitFailed, submitIdle } from "@/lib/submit-status";
import { runMutation } from "./mutation";
import { mutationErrorMessage } from "./mutation-message";

export function useMutate() {
  const zero = useZero<SyncSchema, undefined, SyncContext>();
  const [status, setStatus] = useState<SubmitStatus>(submitIdle);
  const { lifetime, run } = useLifetime();

  const mutateConfirmed = useCallback(
    <A>(workflow: MutationWorkflow<A>) =>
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
    (workflow: MutationWorkflow) => run(Effect.result(mutateConfirmed(workflow))),
    [mutateConfirmed, run],
  );

  return { mutateConfirmed, optimistic, status };
}

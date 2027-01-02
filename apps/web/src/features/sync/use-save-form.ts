import type { MutationError } from "./mutation";
import type { ApiClient } from "@/lib/api";
import type { SubmitStatus } from "@/lib/submit-status";

import { Effect, Fiber } from "effect";
import { useRef, useState } from "react";

import { useLifetime } from "@/hooks/use-lifetime";
import { runtime } from "@/lib/api";
import { submitFailed, submitIdle, submitting } from "@/lib/submit-status";
import { mutationDefect } from "./mutation";

export function useSaveForm<E>(saveErrorMessage: (error: E | MutationError) => string) {
  const [saveStatus, setSaveStatus] = useState<SubmitStatus>(submitIdle);
  const { lifetime } = useLifetime();
  const latestSave = useRef<Fiber.Fiber<void>>(undefined);

  const save = (
    workflow: Effect.Effect<void, E | MutationError, ApiClient>,
    onSaved: () => void,
  ) => {
    const signal = lifetime.current;
    if (!signal) {
      return;
    }

    setSaveStatus(submitting);

    latestSave.current = runtime.runFork(
      workflow.pipe(
        Effect.catchDefect(mutationDefect),
        Effect.match({
          onFailure: (error) => setSaveStatus(submitFailed(saveErrorMessage(error))),
          onSuccess: () => {
            setSaveStatus(submitIdle);
            onSaved();
          },
        }),
      ),
      { signal },
    );
  };

  const stopSaving = () => {
    if (latestSave.current) {
      Effect.runFork(Fiber.interrupt(latestSave.current));
    }

    setSaveStatus(submitIdle);
  };

  return { save, saveStatus, stopSaving };
}

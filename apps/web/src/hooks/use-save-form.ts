import { type Effect, Exit } from "effect";
import { useState } from "react";

import { runtime, type ApiClient } from "@/lib/api";
import {
  submitFailed,
  submitIdle,
  submitting,
  type SubmitFailed,
  type SubmitStatus,
} from "@/lib/submit-status";
import { useLifetime } from "./use-lifetime";

export function useSaveForm<E>(
  withSaveStatus: (
    workflow: Effect.Effect<void, E, ApiClient>,
  ) => Effect.Effect<void | SubmitFailed, never, ApiClient>,
  fallback: string,
) {
  const [saveStatus, setSaveStatus] = useState<SubmitStatus>(submitIdle);
  const lifetime = useLifetime();

  const save = async (workflow: Effect.Effect<void, E, ApiClient>, onSaved: () => void) => {
    const signal = lifetime.current;
    if (!signal) {
      return;
    }

    setSaveStatus(submitting);
    const exit = await runtime.runPromiseExit(withSaveStatus(workflow), { signal });
    if (signal.aborted) {
      return;
    }

    if (Exit.isFailure(exit)) {
      setSaveStatus(submitFailed(fallback));
      return;
    }

    if (exit.value === undefined) {
      setSaveStatus(submitIdle);
      onSaved();
    } else {
      setSaveStatus(exit.value);
    }
  };

  return { save, saveStatus };
}

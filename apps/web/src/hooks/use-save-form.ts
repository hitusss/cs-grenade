import { type Effect, Exit } from "effect";
import { useLayoutEffect, useRef, useState } from "react";

import { runtime, type ApiClient } from "@/lib/api";
import {
  submitFailed,
  submitIdle,
  submitting,
  type SubmitFailed,
  type SubmitStatus,
} from "@/lib/submit-status";

export function useSaveForm<E>(
  withSaveStatus: (
    workflow: Effect.Effect<void, E, ApiClient>,
  ) => Effect.Effect<void | SubmitFailed, never, ApiClient>,
  fallback: string,
) {
  const [saveStatus, setSaveStatus] = useState<SubmitStatus>(submitIdle);
  const session = useRef<AbortController | null>(null);
  useLayoutEffect(() => {
    const controller = new AbortController();
    session.current = controller;

    return () => {
      session.current = null;
      controller.abort();
    };
  }, []);

  const save = async (workflow: Effect.Effect<void, E, ApiClient>, onSaved: () => void) => {
    const signal = session.current?.signal;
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

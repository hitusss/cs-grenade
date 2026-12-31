import { Effect } from "effect";
import { useState } from "react";

import { useLifetime } from "@/hooks/use-lifetime";
import { submitFailed, submitIdle, type SubmitStatus, submitting } from "@/lib/submit-status";
import { signOut as endSession } from "./auth-actions";

export function useSignOut() {
  const lifetime = useLifetime();
  const [status, setStatus] = useState<SubmitStatus>(submitIdle);

  function signOut() {
    const signal = lifetime.current;
    if (!signal) {
      return;
    }

    setStatus(submitting);

    const failed = (message: string) => Effect.sync(() => setStatus(submitFailed(message)));

    endSession().pipe(
      Effect.catchTags({
        AuthRequestFailed: () =>
          failed(
            "Could not sign out because the request failed. Check your connection and try again.",
          ),
        AuthRequestRejected: () =>
          failed(
            "Could not sign out because the server rejected the request. Reload the page to check your session.",
          ),
      }),
      Effect.satisfiesErrorType<never>(),
      (effect) => Effect.runFork(effect, { signal }),
    );
  }

  return { signOut, status };
}

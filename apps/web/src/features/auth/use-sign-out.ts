import type { SubmitStatus } from "@/lib/submit-status";

import { Effect } from "effect";
import { useState } from "react";

import { useLifetime } from "@/hooks/use-lifetime";
import { submitFailed, submitIdle, submitting } from "@/lib/submit-status";
import { signOut as endSession, SignOutFailure } from "./auth-requests";

const signOutFailureMessage = SignOutFailure.match({
  RequestFailed: () =>
    "Could not sign out because the request failed. Check your connection and try again.",
  RequestRejected: () =>
    "Could not sign out because the server rejected the request. Reload the page to check your session.",
});

export function useSignOut() {
  const { run } = useLifetime();
  const [status, setStatus] = useState<SubmitStatus>(submitIdle);

  const signOut = () => {
    setStatus(submitting);

    endSession().pipe(
      Effect.catchTag("SignOutError", ({ reason }) =>
        Effect.sync(() => setStatus(submitFailed(signOutFailureMessage(reason)))),
      ),
      Effect.satisfiesErrorType<never>(),
      run,
    );
  };

  return { signOut, status };
}

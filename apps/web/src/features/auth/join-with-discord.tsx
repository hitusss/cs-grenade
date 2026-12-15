import type { JoinError } from "./join-error";

import * as Effect from "effect/Effect";
import { useState } from "react";

import { admissionErrors, type Admission } from "@cs-grenade/contracts";

import { Button } from "@/components/ui/button";
import { signInWithDiscord } from "./actions";

const errorMessages: Record<JoinError, string> = {
  [admissionErrors.inviteRequired]: "You need an Invite to join.",
  [admissionErrors.inviteInvalid]: "This Invite has expired, was revoked or was already used.",
  [admissionErrors.setupClaimed]: "Someone already set up CS-Grenade and became its Owner.",
  [admissionErrors.setupTokenInvalid]: "This setup link is not valid.",
  UNKNOWN: "Could not join with Discord. Please try again.",
};

export const joinErrorMessage = (error: JoinError): string => errorMessages[error];

export function JoinWithDiscord({
  admission,
  errorCallbackURL,
  children,
}: {
  admission: Admission;
  errorCallbackURL: string;
  children: string;
}) {
  const [isJoining, setIsJoining] = useState(false);
  const [failed, setFailed] = useState(false);

  async function join() {
    setIsJoining(true);
    setFailed(false);
    if (await Effect.runPromise(Effect.isSuccess(signInWithDiscord(errorCallbackURL, admission))))
      return;
    setFailed(true);
    setIsJoining(false);
  }

  return (
    <>
      <Button size="lg" onClick={join} disabled={isJoining}>
        {isJoining ? "Connecting to Discord…" : children}
      </Button>
      {failed && (
        <p role="alert" className="text-sm text-destructive">
          Could not connect to Discord. Please try again.
        </p>
      )}
    </>
  );
}

import type { JoinError } from "./join-error";

import { useState } from "react";

import { admissionErrors, type Admission, type AdmissionState } from "@cs-grenade/contracts";

import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";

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
    try {
      const { data, error } = await authClient.signIn.social({
        provider: "discord",
        callbackURL: "/",
        errorCallbackURL,
        requestSignUp: true,
        additionalData: { admission } satisfies AdmissionState,
      });
      if (!error && data?.redirect && data.url) return;
    } catch {}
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

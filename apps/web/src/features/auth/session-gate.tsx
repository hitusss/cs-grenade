import type { User } from "better-auth";
import type { ReactNode } from "react";

import { LoadingState } from "@/components/content-state";
import { Button } from "@/components/ui/button";
import { useForgetSyncedData } from "@/features/sync/use-forget-synced-data";
import { AuthHeading, AuthLayout } from "./auth-layout";
import { DiscordSignInButton } from "./discord-sign-in-button";
import { useDiscordSignIn } from "./use-discord-sign-in";
import { SessionCheck, useSessionCheck } from "./use-session-check";

export function SessionGate({
  children,
  signInFailed,
}: {
  children: (user: User) => ReactNode;
  signInFailed: boolean;
}) {
  const { sessionCheck, refetch } = useSessionCheck();
  useForgetSyncedData({ signedOut: SessionCheck.guards.SignedOut(sessionCheck) });

  return SessionCheck.match(sessionCheck, {
    SignedIn: ({ user }) => children(user),
    Checking: () => (
      <AuthLayout>
        <LoadingState label="Checking your session…" />
      </AuthLayout>
    ),
    Unavailable: () => (
      <AuthLayout>
        <p role="alert" className="text-sm text-destructive">
          Could not check your session because the server did not confirm it. Try again.
        </p>
        <Button onClick={() => void refetch()}>Try again</Button>
      </AuthLayout>
    ),
    SignedOut: () => (
      <AuthLayout>
        <SignIn signInFailed={signInFailed} />
      </AuthLayout>
    ),
  });
}

function SignIn({ signInFailed }: { signInFailed: boolean }) {
  const { signIn, state } = useDiscordSignIn({
    failureUrl: "/?signIn=failed",
    callbackFailed: signInFailed,
  });

  return (
    <>
      <AuthHeading
        title="Sign in to CS-Grenade"
        description="Use the Discord account you joined with. New here? Ask a Member for an Invite."
      />
      <DiscordSignInButton state={state} onSignIn={signIn}>
        Continue with Discord
      </DiscordSignInButton>
    </>
  );
}

import type { User } from "better-auth";

import * as Effect from "effect/Effect";
import { useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";
import { signInWithDiscord } from "./actions";
import { AuthHeading, AuthLayout } from "./auth-layout";

export function SessionGate({
  children,
  signInFailed,
}: {
  children: (user: User) => ReactNode;
  signInFailed: boolean;
}) {
  const { data, error, isPending, refetch } = authClient.useSession();

  if (!error && data?.user) return children(data.user);

  return (
    <AuthLayout>
      {isPending ? (
        <p role="status" className="text-sm text-muted-foreground">
          Checking your session…
        </p>
      ) : error && error.status !== 401 ? (
        <>
          <p role="alert" className="text-sm text-destructive">
            Could not check your session. Please try again.
          </p>
          <Button onClick={() => void refetch()}>Retry</Button>
        </>
      ) : (
        <SignIn signInFailed={signInFailed} />
      )}
    </AuthLayout>
  );
}

function SignIn({ signInFailed }: { signInFailed: boolean }) {
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [hasError, setHasError] = useState(signInFailed);

  async function signIn() {
    setIsSigningIn(true);
    setHasError(false);
    if (await Effect.runPromise(Effect.isSuccess(signInWithDiscord("/?signIn=failed")))) return;
    setHasError(true);
    setIsSigningIn(false);
  }

  return (
    <>
      <AuthHeading
        title="Sign in to CS-Grenade"
        description="Use the Discord account you joined with. New here? Ask a Member for an Invite."
      />
      <Button size="lg" onClick={signIn} disabled={isSigningIn}>
        {isSigningIn ? "Connecting to Discord…" : "Continue with Discord"}
      </Button>
      {hasError && (
        <p role="alert" className="text-sm text-destructive">
          Could not sign in with Discord. Only Members can sign in, so you need to join with an
          Invite first.
        </p>
      )}
    </>
  );
}

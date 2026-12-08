import type { User } from "better-auth";

import { useState, type ReactNode } from "react";

import logo from "@/assets/logo.svg?url&no-inline";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";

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
    <main className="flex min-h-svh items-center justify-center bg-background p-6 md:p-10">
      <div className="flex w-full max-w-sm flex-col gap-6 text-center">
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
      </div>
    </main>
  );
}

function SignIn({ signInFailed }: { signInFailed: boolean }) {
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [hasError, setHasError] = useState(signInFailed);

  async function signIn() {
    setIsSigningIn(true);
    setHasError(false);
    try {
      const { data, error } = await authClient.signIn.social({
        provider: "discord",
        callbackURL: "/",
        errorCallbackURL: "/?signIn=failed",
      });
      if (!error && data?.redirect && data.url) return;
    } catch {}
    setHasError(true);
    setIsSigningIn(false);
  }

  return (
    <>
      <div className="flex flex-col items-center gap-2">
        <img src={logo} alt="" className="size-32" />
        <h1 className="text-xl font-bold">Sign in to CS-Grenade</h1>
        <p className="text-sm text-muted-foreground">
          Use your approved Discord account to continue.
        </p>
      </div>
      <Button size="lg" onClick={signIn} disabled={isSigningIn}>
        {isSigningIn ? "Connecting to Discord…" : "Continue with Discord"}
      </Button>
      {hasError && (
        <p role="alert" className="text-sm text-destructive">
          Could not sign in with Discord. Check that you’re using an approved account and try again.
        </p>
      )}
    </>
  );
}

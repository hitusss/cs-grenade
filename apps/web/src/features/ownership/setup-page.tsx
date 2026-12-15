import type { JoinError } from "@/features/auth/join-error";

import { Link } from "@tanstack/react-router";

import { buttonVariants } from "@/components/ui/button";
import { AuthHeading, AuthLayout } from "@/features/auth/auth-layout";
import { JoinWithDiscord, joinErrorMessage } from "@/features/auth/join-with-discord";
import { useApi } from "@/lib/use-api";

export function SetupPage({
  token,
  error,
}: {
  token: string | undefined;
  error: JoinError | undefined;
}) {
  const status = useApi((api) => api.ownership.setupStatus(), []);

  return (
    <AuthLayout>
      {status.status === "loading" ? (
        <p role="status" className="text-sm text-muted-foreground">
          Checking setup…
        </p>
      ) : status.status === "failure" ? (
        <p role="alert" className="text-sm text-destructive">
          Could not check whether CS-Grenade is set up. Please reload the page.
        </p>
      ) : status.value.claimed ? (
        <>
          <AuthHeading
            title="CS-Grenade is set up"
            description="It already has an Owner. Sign in, or ask a Member for an Invite."
          />
          <Link to="/" search={{ signIn: undefined }} className={buttonVariants({ size: "lg" })}>
            Go to sign in
          </Link>
        </>
      ) : token === undefined ? (
        <AuthHeading
          title="Set up CS-Grenade"
          description="Open the private setup link from the deployment’s Alchemy state."
        />
      ) : (
        <>
          <AuthHeading
            title="Set up CS-Grenade"
            description="Sign in with Discord to become the Owner. The Owner can manage everything and invite everyone else."
          />
          <JoinWithDiscord
            admission={{ kind: "setup", token }}
            errorCallbackURL={`/setup?token=${encodeURIComponent(token)}`}
          >
            Become the Owner with Discord
          </JoinWithDiscord>
        </>
      )}
      {error !== undefined && (
        <p role="alert" className="text-sm text-destructive">
          {joinErrorMessage(error)}
        </p>
      )}
    </AuthLayout>
  );
}

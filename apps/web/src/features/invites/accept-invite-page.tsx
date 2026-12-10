import type { JoinError } from "@/features/auth/join-error";

import { Link } from "@tanstack/react-router";
import * as DateTime from "effect/DateTime";

import { buttonVariants } from "@/components/ui/button";
import { AuthHeading, AuthLayout } from "@/features/auth/auth-layout";
import { JoinWithDiscord, joinErrorMessage } from "@/features/auth/join-with-discord";
import { authClient } from "@/lib/auth-client";
import { formatRelative } from "@/lib/format-time";
import { useApi } from "@/lib/use-api";

export function AcceptInvitePage({
  inviteId,
  error,
}: {
  inviteId: string;
  error: JoinError | undefined;
}) {
  const session = authClient.useSession();
  const preview = useApi((api) => api.invites.preview({ params: { inviteId } }), [inviteId]);
  const openApp = (
    <Link to="/" search={{ signIn: undefined }} className={buttonVariants({ size: "lg" })}>
      Open CS-Grenade
    </Link>
  );

  return (
    <AuthLayout>
      {session.isPending || preview.status === "loading" ? (
        <p role="status" className="text-sm text-muted-foreground">
          Checking your Invite…
        </p>
      ) : session.data?.user ? (
        <>
          <AuthHeading
            title="You’re already a Member"
            description={`You’re signed in as ${session.data.user.name}. Invites are for people who haven’t joined yet.`}
          />
          {openApp}
        </>
      ) : preview.status === "failure" ? (
        <>
          <AuthHeading
            title="This Invite doesn’t work"
            description={
              preview.error?._tag === "InviteNotFound"
                ? "It has expired, was revoked or was already used. Ask for a new one."
                : "Could not check the Invite. Please reload the page."
            }
          />
          {openApp}
        </>
      ) : (
        <>
          <AuthHeading
            title="You’re invited to CS-Grenade"
            description={
              preview.value.expiresAt === null
                ? "Join with your Discord account. The Invite works once."
                : `Join with your Discord account. The Invite works once and expires ${formatRelative(DateTime.toEpochMillis(preview.value.expiresAt))}.`
            }
          />
          <JoinWithDiscord
            admission={{ kind: "invite", inviteId }}
            errorCallbackURL={`/invite/${encodeURIComponent(inviteId)}`}
          >
            Accept Invite with Discord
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

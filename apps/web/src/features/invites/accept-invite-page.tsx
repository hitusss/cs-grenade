import type { JoinError } from "@/features/auth/join-error";

import { Link } from "@tanstack/react-router";
import { DateTime, Match, Option } from "effect";

import { Admission } from "@cs-grenade/contracts/auth";
import { inviteErrorMessage } from "@cs-grenade/contracts/invites-messages";

import { LoadingState } from "@/components/content-state";
import { buttonVariants } from "@/components/ui/button";
import { AuthHeading, AuthLayout } from "@/features/auth/auth-layout";
import { joinErrorMessage } from "@/features/auth/join-error";
import { JoinWithDiscord } from "@/features/auth/join-with-discord";
import { SessionCheck, useSessionCheck } from "@/features/auth/session-check";
import { useForgetSyncedData } from "@/features/sync/use-forget-synced-data";
import { ApiResult, useApi } from "@/hooks/use-api";
import { useNow } from "@/hooks/use-now";
import { formatRelativeOrDate } from "@/lib/format-time";

export function AcceptInvitePage({
  secret,
  error,
}: {
  secret: string;
  error: JoinError | undefined;
}) {
  const { sessionCheck } = useSessionCheck();
  useForgetSyncedData({ signedOut: SessionCheck.guards.SignedOut(sessionCheck) });
  const preview = useApi((api) => api.invites.preview({ params: { secret } }), [secret]);
  const now = useNow();
  const openApp = (
    <Link to="/" search={{ signIn: undefined }} className={buttonVariants({ size: "lg" })}>
      Open CS-Grenade
    </Link>
  );

  const checking = <LoadingState label="Checking your Invite…" />;

  const invite = () => {
    if (ApiResult.guards.Loading(preview)) {
      return checking;
    }

    if (ApiResult.guards.Failure(preview)) {
      return (
        <>
          <AuthHeading
            title="Could not verify this Invite"
            description={Option.match(preview.error, {
              onNone: () => "The Invite check stopped unexpectedly. Reload the page.",
              onSome: (failure) =>
                Match.valueTags(failure, {
                  InviteNotFound: inviteErrorMessage,
                  TooManyRequests: () =>
                    "Could not check the Invite because too many requests came from your network. Wait a minute, then reload the page.",
                  ServiceUnavailable: () =>
                    "The Invite service is unavailable. Reload the page later.",
                  HttpClientError: () =>
                    "Could not get a response to the Invite check. Reload the page to try again.",
                  SchemaError: () =>
                    "The Invite check returned an unexpected response. Reload the page.",
                }),
            })}
          />
          {openApp}
        </>
      );
    }

    return (
      <>
        <AuthHeading
          title="You’re invited to CS-Grenade"
          description={
            preview.value.expiresAt === null
              ? "Join with your Discord account. The Invite works once."
              : `Join with your Discord account. The Invite works once and expires ${formatRelativeOrDate(DateTime.toEpochMillis(preview.value.expiresAt), now)}.`
          }
        />
        <JoinWithDiscord
          admission={Admission.cases.invite.make({ secret })}
          failureUrl={`/invite/${encodeURIComponent(secret)}`}
        >
          Accept Invite with Discord
        </JoinWithDiscord>
      </>
    );
  };

  const content = SessionCheck.match(sessionCheck, {
    Checking: () => checking,
    SignedIn: ({ user }) => (
      <>
        <AuthHeading
          title="You’re already a Member"
          description={`You’re signed in as ${user.name}. Open CS-Grenade to continue.`}
        />
        {openApp}
      </>
    ),
    SignedOut: invite,
    Unavailable: invite,
  });

  return (
    <AuthLayout>
      {content}
      {error !== undefined && (
        <p role="alert" className="text-sm text-destructive">
          {joinErrorMessage(error)}
        </p>
      )}
    </AuthLayout>
  );
}

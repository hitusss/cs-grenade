import type { JoinError } from "@/features/auth/join-error";

import { Link } from "@tanstack/react-router";
import { DateTime, Match, Option } from "effect";
import { useEffect, useState } from "react";

import { Admission } from "@cs-grenade/contracts/auth";
import { inviteErrorMessage } from "@cs-grenade/contracts/invites-messages";
import { checkRateLimitMessage } from "@cs-grenade/contracts/too-many-requests-messages";

import { LoadingState } from "@/components/content-state";
import { buttonVariants } from "@/components/ui/button";
import { AuthHeading, AuthLayout } from "@/features/auth/auth-layout";
import { joinErrorMessage } from "@/features/auth/join-error";
import { JoinWithDiscord } from "@/features/auth/join-with-discord";
import { SessionCheck, useSessionCheck } from "@/features/auth/use-session-check";
import { useForgetSyncedData } from "@/features/sync/use-forget-synced-data";
import { ApiResult, useApi } from "@/hooks/use-api";
import { useNow } from "@/hooks/use-now";
import { formatRelativeOrDate } from "@/lib/format-time";
import { askAboutTrace } from "@/lib/trace-id";
import { hasExpired } from "./invite-status";

export function AcceptInvitePage({
  secret,
  error,
}: {
  secret: string;
  error: Option.Option<JoinError>;
}) {
  const { sessionCheck } = useSessionCheck();
  useForgetSyncedData({ signedOut: SessionCheck.guards.SignedOut(sessionCheck) });
  const [checkedAgain, setCheckedAgain] = useState(false);
  const preview = useApi(
    (api) => api.invites.preview({ params: { secret } }),
    `${secret}/${checkedAgain}`,
  );
  const now = useNow();
  const expiresAt = ApiResult.guards.Success(preview)
    ? Option.map(Option.fromNullishOr(preview.value.expiresAt), DateTime.toEpochMillis)
    : Option.none();
  const expired = Option.exists(expiresAt, (time) => hasExpired(time, now));
  const shownExpiry = expired ? Option.none() : expiresAt;

  useEffect(() => {
    if (expired) {
      setCheckedAgain(true);
    }
  }, [expired]);

  const openApp = (
    <Link to="/" search={{ signIn: undefined }} className={buttonVariants({ size: "lg" })}>
      Open CS-Grenade
    </Link>
  );

  const checking = <LoadingState label="Checking your Invite…" />;

  const invite = () =>
    Match.valueTags(preview, {
      Loading: () => checking,
      Failure: ({ error }) => (
        <>
          <div role="alert">
            <AuthHeading
              title="Could not verify this Invite"
              description={Option.match(error, {
                onNone: () => "The Invite check stopped unexpectedly. Reload the page.",
                onSome: (failure) =>
                  Match.valueTags(failure, {
                    InviteNotFound: inviteErrorMessage,
                    TooManyRequests: (error) =>
                      checkRateLimitMessage(error, { checked: "the Invite" }),
                    ServiceUnavailable: ({ traceId }) =>
                      `The Invite service is unavailable. Reload the page later, ${askAboutTrace(traceId)}.`,
                    HttpClientError: () =>
                      "Could not get a response to the Invite check. Reload the page to try again.",
                    SchemaError: () =>
                      "The Invite check returned an unexpected response. Reload the page.",
                  }),
              })}
            />
          </div>
          {openApp}
        </>
      ),
      Success: () => (
        <>
          <AuthHeading
            title="You're invited to CS-Grenade"
            description={Option.match(shownExpiry, {
              onNone: () => "Join with your Discord account. The Invite works once.",
              onSome: (time) =>
                `Join with your Discord account. The Invite works once and expires ${formatRelativeOrDate(time, now)}.`,
            })}
          />
          <JoinWithDiscord
            admission={Admission.cases.invite.make({ secret })}
            failureUrl={`/invite/${encodeURIComponent(secret)}`}
          >
            Accept Invite with Discord
          </JoinWithDiscord>
        </>
      ),
    });

  const content = SessionCheck.match(sessionCheck, {
    Checking: () => checking,
    SignedIn: ({ user }) => (
      <>
        <AuthHeading
          title="You're already a Member"
          description={`You're signed in as ${user.name}. Open CS-Grenade to continue.`}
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
      {Option.isSome(error) && (
        <p role="alert" className="text-sm text-destructive">
          {joinErrorMessage(error.value)}
        </p>
      )}
    </AuthLayout>
  );
}

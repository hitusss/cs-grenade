import type { JoinError } from "@/features/auth/join-error";

import { Link } from "@tanstack/react-router";
import { Match, Option } from "effect";

import { Admission } from "@cs-grenade/contracts/auth";
import { checkRateLimitMessage } from "@cs-grenade/contracts/too-many-requests-messages";

import { LoadingState } from "@/components/content-state";
import { buttonVariants } from "@/components/ui/button";
import { AuthHeading, AuthLayout } from "@/features/auth/auth-layout";
import { joinErrorMessage } from "@/features/auth/join-error";
import { JoinWithDiscord } from "@/features/auth/join-with-discord";
import { useApi } from "@/hooks/use-api";

export function SetupPage({
  token,
  error,
}: {
  token: Option.Option<string>;
  error: Option.Option<JoinError>;
}) {
  const status = useApi((api) => api.ownership.setupStatus(), []);

  return (
    <AuthLayout>
      {Match.valueTags(status, {
        Loading: () => <LoadingState label="Checking Setup…" />,
        Failure: ({ error }) => (
          <div role="alert">
            <AuthHeading
              title="Could not check Setup"
              description={Option.match(error, {
                onNone: () => "The Setup check stopped unexpectedly. Reload the page.",
                onSome: (failure) =>
                  Match.valueTags(failure, {
                    TooManyRequests: (error) => checkRateLimitMessage(error, { checked: "Setup" }),
                    ServiceUnavailable: ({ traceId }) =>
                      `The Setup service is unavailable. Reload the page later, or look up trace ID ${traceId} in the Server's telemetry.`,
                    HttpClientError: () =>
                      "Could not get a response to the Setup check. Reload the page to try again.",
                    SchemaError: () =>
                      "The Setup check returned an unexpected response. Reload the page.",
                  }),
              })}
            />
          </div>
        ),
        Success: ({ value }) => {
          if (value.claimed) {
            return (
              <>
                <AuthHeading
                  title="CS-Grenade is set up"
                  description="CS-Grenade already has an Owner. Sign in with your Discord account."
                />
                <Link
                  to="/"
                  search={{ signIn: undefined }}
                  className={buttonVariants({ size: "lg" })}
                >
                  Go to sign in
                </Link>
              </>
            );
          } else if (Option.isNone(token)) {
            return (
              <AuthHeading
                title="Set up CS-Grenade"
                description="Open the Setup link printed when CS-Grenade was deployed."
              />
            );
          } else {
            return (
              <>
                <AuthHeading
                  title="Set up CS-Grenade"
                  description="Sign in with Discord to become the Owner. The Owner can manage everything and invite everyone else."
                />
                <JoinWithDiscord
                  admission={Admission.cases.setup.make({ token: token.value })}
                  failureUrl={`/setup?token=${encodeURIComponent(token.value)}`}
                >
                  Become the Owner with Discord
                </JoinWithDiscord>
              </>
            );
          }
        },
      })}
      {Option.isSome(error) && (
        <p role="alert" className="text-sm text-destructive">
          {joinErrorMessage(error.value)}
        </p>
      )}
    </AuthLayout>
  );
}

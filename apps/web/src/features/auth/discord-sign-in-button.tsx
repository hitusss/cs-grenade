import { Match } from "effect";

import { Button } from "@/components/ui/button";
import { DiscordSignIn } from "./use-discord-sign-in";

export function DiscordSignInButton({
  state,
  onSignIn,
  children,
}: {
  state: DiscordSignIn;
  onSignIn: () => void;
  children: string;
}) {
  const connecting = DiscordSignIn.guards.Connecting(state);
  const message = DiscordSignIn.match(state, {
    Idle: () => null,
    Connecting: () => null,
    CallbackFailed: () =>
      "Could not sign in with Discord. Try again with the Discord account you joined with.",
    Failed: ({ error }) =>
      Match.valueTags(error, {
        AuthRequestFailed: () =>
          "Could not sign in with Discord because the request failed. Check your connection and try again.",
        AuthRequestRejected: () =>
          "Could not sign in with Discord because the server refused the request. Wait a minute, then try again.",
        MissingDiscordRedirect: () =>
          "Could not open Discord because the sign-in response had no redirect link. Try signing in again.",
      }),
  });

  return (
    <>
      <Button size="lg" onClick={onSignIn} disabled={connecting}>
        {connecting ? "Connecting to Discord…" : children}
      </Button>
      {message !== null && (
        <p role="alert" className="text-sm text-destructive">
          {message}
        </p>
      )}
    </>
  );
}

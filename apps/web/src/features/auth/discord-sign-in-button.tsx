import type { SignInError } from "./auth-requests";

import { Option } from "effect";

import { Button } from "@/components/ui/button";
import { SignInFailure } from "./auth-requests";
import { DiscordSignIn } from "./use-discord-sign-in";

const signInErrorMessage = ({ reason }: SignInError) =>
  SignInFailure.match(reason, {
    RequestFailed: () =>
      "Could not sign in with Discord because the request failed. Check your connection and try again.",
    RequestRejected: () =>
      "Could not sign in with Discord because the server refused the request. Wait a minute, then try again.",
    RedirectMissing: () =>
      "Could not open Discord because the sign-in response had no redirect link. Try signing in again.",
  });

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
    Idle: () => Option.none<string>(),
    Connecting: () => Option.none<string>(),
    CallbackFailed: () =>
      Option.some(
        "Could not sign in with Discord. Try again with the Discord account you joined with.",
      ),
    Failed: ({ error }) => Option.some(signInErrorMessage(error)),
  });

  return (
    <>
      <Button size="lg" onClick={onSignIn} disabled={connecting}>
        {connecting ? "Connecting to Discord…" : children}
      </Button>
      {Option.isSome(message) && (
        <p role="alert" className="text-sm text-destructive">
          {message.value}
        </p>
      )}
    </>
  );
}

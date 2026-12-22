import type { Admission } from "@cs-grenade/contracts/auth";

import { DiscordSignInButton } from "./discord-sign-in-button";
import { useDiscordSignIn } from "./use-discord-sign-in";

export function JoinWithDiscord({
  admission,
  failureUrl,
  children,
}: {
  admission: Admission;
  failureUrl: string;
  children: string;
}) {
  const { signIn, state } = useDiscordSignIn({ admission, failureUrl });

  return (
    <DiscordSignInButton state={state} onSignIn={() => void signIn()}>
      {children}
    </DiscordSignInButton>
  );
}

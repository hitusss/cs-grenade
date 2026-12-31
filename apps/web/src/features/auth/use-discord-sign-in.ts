import type { Admission } from "@cs-grenade/contracts/auth";

import { Effect, Schema } from "effect";
import { useState } from "react";

import { useLifetime } from "@/hooks/use-lifetime";
import { SignInError, signInWithDiscord } from "./auth-actions";

export const DiscordSignIn = Schema.TaggedUnion({
  Idle: {},
  Connecting: {},
  CallbackFailed: {},
  Failed: { error: SignInError },
});
export type DiscordSignIn = typeof DiscordSignIn.Type;

export function useDiscordSignIn({
  failureUrl,
  admission,
  callbackFailed,
}: {
  readonly failureUrl: string;
  readonly admission?: Admission;
  readonly callbackFailed?: boolean;
}) {
  const lifetime = useLifetime();
  const [state, setState] = useState<DiscordSignIn>(() =>
    callbackFailed
      ? DiscordSignIn.cases.CallbackFailed.make({})
      : DiscordSignIn.cases.Idle.make({}),
  );

  function signIn() {
    const signal = lifetime.current;
    if (!signal) {
      return;
    }

    setState(DiscordSignIn.cases.Connecting.make({}));

    const failed = (error: SignInError) =>
      Effect.sync(() => setState(DiscordSignIn.cases.Failed.make({ error })));

    signInWithDiscord(failureUrl, admission).pipe(
      Effect.catchTags({
        AuthRequestFailed: failed,
        AuthRequestRejected: failed,
        MissingDiscordRedirect: failed,
      }),
      Effect.satisfiesErrorType<never>(),
      (effect) => Effect.runFork(effect, { signal }),
    );
  }

  return { signIn, state };
}

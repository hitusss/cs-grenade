import type { Admission } from "@cs-grenade/contracts/auth";

import { Effect, Schema } from "effect";
import { useState } from "react";

import { SignInError, signInWithDiscord } from "./actions";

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
  const [state, setState] = useState<DiscordSignIn>(() =>
    callbackFailed
      ? DiscordSignIn.cases.CallbackFailed.make({})
      : DiscordSignIn.cases.Idle.make({}),
  );

  async function signIn() {
    setState(DiscordSignIn.cases.Connecting.make({}));

    const failed = (error: SignInError) =>
      Effect.sync(() => setState(DiscordSignIn.cases.Failed.make({ error })));

    await signInWithDiscord(failureUrl, admission).pipe(
      Effect.catchTags({
        AuthRequestFailed: failed,
        AuthRequestRejected: failed,
        MissingDiscordRedirect: failed,
      }),
      Effect.satisfiesErrorType<never>(),
      Effect.runPromise,
    );
  }

  return { signIn, state };
}

import type { Admission, AdmissionState } from "@cs-grenade/contracts";

import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { authClient } from "@/lib/auth-client";

class AuthActionFailed extends Schema.TaggedError<
  AuthActionFailed,
  { readonly brand: unique symbol }
>()("AuthActionFailed", { cause: Schema.Defect() }) {}

const failed = (cause: unknown) => new AuthActionFailed({ cause });

export const signInWithDiscord = Effect.fn("Auth.signInWithDiscord")(function* (
  errorCallbackURL: string,
  admission?: Admission,
) {
  const { data, error } = yield* Effect.tryPromise({
    try: () =>
      authClient.signIn.social({
        provider: "discord",
        callbackURL: "/",
        errorCallbackURL,
        ...(admission === undefined
          ? {}
          : {
              requestSignUp: true,
              additionalData: { admission } satisfies AdmissionState,
            }),
      }),
    catch: failed,
  });
  if (error) return yield* failed(error);
  if (!data?.redirect || !data.url) return yield* failed(new Error("Missing Discord redirect"));
});

export const signOut = Effect.fn("Auth.signOut")(function* () {
  const { error } = yield* Effect.tryPromise({ try: () => authClient.signOut(), catch: failed });
  if (error) return yield* failed(error);
});

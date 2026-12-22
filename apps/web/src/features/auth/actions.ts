import type { Admission, AdmissionState } from "@cs-grenade/contracts";

import { Effect, Schema } from "effect";

import { authClient } from "@/features/auth/auth-client";

const requestFailure = {
  operation: Schema.Literals(["signInWithDiscord", "signOut"]),
  cause: Schema.Defect(),
};

class AuthRequestFailed extends Schema.TaggedError<
  AuthRequestFailed,
  { readonly brand: unique symbol }
>()("AuthRequestFailed", requestFailure) {}

class AuthRequestRejected extends Schema.TaggedError<
  AuthRequestRejected,
  { readonly brand: unique symbol }
>()("AuthRequestRejected", requestFailure) {}

class MissingDiscordRedirect extends Schema.TaggedError<
  MissingDiscordRedirect,
  { readonly brand: unique symbol }
>()("MissingDiscordRedirect", {}) {}

export const SignInError = Schema.Union([
  AuthRequestFailed,
  AuthRequestRejected,
  MissingDiscordRedirect,
]);
export type SignInError = typeof SignInError.Type;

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
    catch: (cause) => new AuthRequestFailed({ operation: "signInWithDiscord", cause }),
  });

  if (error) {
    return yield* new AuthRequestRejected({ operation: "signInWithDiscord", cause: error });
  }

  if (!data?.redirect || !data.url) {
    return yield* new MissingDiscordRedirect();
  }
});

export const signOut = Effect.fn("Auth.signOut")(function* () {
  const { error } = yield* Effect.tryPromise({
    try: () => authClient.signOut(),
    catch: (cause) => new AuthRequestFailed({ operation: "signOut", cause }),
  });

  if (error) {
    return yield* new AuthRequestRejected({ operation: "signOut", cause: error });
  }
});

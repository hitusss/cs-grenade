import type { Admission, AdmissionState } from "@cs-grenade/contracts/auth";

import { Effect, Schema } from "effect";

import { authClient } from "./auth-client";

const requestFailures = {
  RequestFailed: { cause: Schema.Defect() },
  RequestRejected: { cause: Schema.Defect() },
};

export const SignInFailure = Schema.TaggedUnion({ ...requestFailures, RedirectMissing: {} });

export class SignInError extends Schema.TaggedError<
  SignInError,
  { readonly brand: unique symbol }
>()("SignInError", { reason: SignInFailure }) {}

export const SignOutFailure = Schema.TaggedUnion(requestFailures);

class SignOutError extends Schema.TaggedError<SignOutError, { readonly brand: unique symbol }>()(
  "SignOutError",
  { reason: SignOutFailure },
) {}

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
    catch: (cause) =>
      new SignInError({ reason: SignInFailure.cases.RequestFailed.make({ cause }) }),
  });

  if (error) {
    return yield* new SignInError({
      reason: SignInFailure.cases.RequestRejected.make({ cause: error }),
    });
  }

  if (!data?.redirect || !data.url) {
    return yield* new SignInError({ reason: SignInFailure.cases.RedirectMissing.make({}) });
  }
});

export const signOut = Effect.fn("Auth.signOut")(function* () {
  const { error } = yield* Effect.tryPromise({
    try: () => authClient.signOut(),
    catch: (cause) =>
      new SignOutError({ reason: SignOutFailure.cases.RequestFailed.make({ cause }) }),
  });

  if (error) {
    return yield* new SignOutError({
      reason: SignOutFailure.cases.RequestRejected.make({ cause: error }),
    });
  }
});

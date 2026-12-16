import type { AdmissionError } from "@cs-grenade/contracts/auth";
import type { AnyRelations } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import type { AuthTransaction } from "./auth-transaction.ts";

import { APIError, getOAuthState } from "better-auth/api";
import { Effect, Predicate, Schema } from "effect";

import { AdmissionReader, AdmissionWriter } from "./admission-repository.ts";
import { admissionPolicy, AdmissionRefused, decodeAdmission } from "./admission.ts";

class MissingSignupTransaction extends Schema.TaggedError<
  MissingSignupTransaction,
  { readonly brand: unique symbol }
>()("MissingSignupTransaction", {}) {}

class OAuthStateError extends Schema.TaggedError<
  OAuthStateError,
  { readonly brand: unique symbol }
>()("OAuthStateError", {
  cause: Schema.Defect(),
}) {}

const currentState = Effect.fn("Admission.getOAuthState")(function* () {
  return yield* Effect.tryPromise({
    try: () => getOAuthState(),
    catch: (cause) => new OAuthStateError({ cause }),
  });
});

const messages: Record<AdmissionError, string> = {
  INVITE_REQUIRED: "You need an Invite to join.",
  INVITE_INVALID: "This Invite is no longer valid.",
  SETUP_CLAIMED: "This installation already has an Owner.",
  SETUP_TOKEN_INVALID: "This setup link is not valid.",
};

const runHook = <E>(hook: Effect.Effect<void, E | AdmissionRefused>) =>
  Effect.runPromise(
    hook.pipe(
      Effect.mapError((error) =>
        error instanceof AdmissionRefused
          ? new APIError("FORBIDDEN", { code: error.code, message: messages[error.code] })
          : error,
      ),
    ),
  );

export const admissionHooks = <Relations extends AnyRelations>(options: {
  readonly database: NodePgDatabase<Relations>;
  readonly currentTransaction: () => AuthTransaction<Relations> | undefined;
  readonly ownerSetupToken: string;
}) => {
  const policy = admissionPolicy(options.ownerSetupToken);
  const beforeUser = Effect.fn("Admission.beforeUser")(function* () {
    const admission = yield* decodeAdmission(yield* currentState());
    return yield* policy
      .check(admission)
      .pipe(
        Effect.provide(AdmissionReader.layer(options.currentTransaction() ?? options.database)),
      );
  });

  const beforeAccount = Effect.fn("Admission.beforeAccount")(function* (account: unknown) {
    const state = yield* currentState();
    if (!Predicate.hasProperty(state, "admission")) return;
    const admission = yield* decodeAdmission(state);
    const tx = options.currentTransaction();
    if (!tx) return yield* new MissingSignupTransaction();
    return yield* policy
      .claim(admission, account)
      .pipe(Effect.provide([AdmissionReader.layer(tx), AdmissionWriter.layer(tx)]));
  });

  return {
    user: { create: { before: () => runHook(beforeUser()) } },
    account: {
      create: { before: (account: { readonly userId: string }) => runHook(beforeAccount(account)) },
    },
  };
};

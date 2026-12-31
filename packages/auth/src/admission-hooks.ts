import type { AdmissionError } from "@cs-grenade/contracts/auth";
import type { Database } from "@cs-grenade/db";
import type { AdmissionPersistenceError } from "./admission-query.ts";
import type { AuthTransaction } from "./auth-transaction.ts";

import { APIError, getOAuthState } from "better-auth/api";
import { type Context, Effect, Option, Predicate, Schema } from "effect";

import { admissionPolicy, decodeAdmission, type InvalidSignupAccount } from "./admission.ts";
import { authOperation } from "./telemetry-names.ts";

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

export const admissionHookErrors = {
  [MissingSignupTransaction.identifier]: "auth",
  [OAuthStateError.identifier]: "auth",
} as const;

const currentState = Effect.fn(authOperation("Admission.getOAuthState"))(function* () {
  return yield* Effect.tryPromise({
    try: () => getOAuthState(),
    catch: (cause) => new OAuthStateError({ cause }),
  });
});

const admissionErrorTags = [
  "INVITE_REQUIRED",
  "ADMISSION_INVALID",
  "INVITE_INVALID",
  "SETUP_CLAIMED",
  "SETUP_TOKEN_INVALID",
] as const;

const forbidden = (error: AdmissionError) =>
  Effect.fail(new APIError("FORBIDDEN", { code: error._tag }));

export const admissionHooks = (options: {
  readonly database: Database["Service"];
  readonly currentTransaction: () => Option.Option<AuthTransaction>;
  readonly ownerSetupToken: string;
  readonly effectContext: Context.Context<never>;
}) => {
  const policy = admissionPolicy(options.ownerSetupToken);

  const beforeUser = Effect.fn(authOperation("Admission.beforeUser"))(
    function* () {
      const state = yield* currentState();
      const admission = yield* decodeAdmission(state);

      const database = Option.getOrElse(options.currentTransaction(), () => options.database);

      return yield* policy.check(database, admission);
    },
    Effect.catchTag(admissionErrorTags, forbidden),
    Effect.satisfiesErrorType<APIError | OAuthStateError | AdmissionPersistenceError>(),
  );

  const beforeAccount = Effect.fn(authOperation("Admission.beforeAccount"))(
    function* (account: unknown) {
      const state = yield* currentState();
      if (!Predicate.hasProperty(state, "admission")) {
        return;
      }

      const admission = yield* decodeAdmission(state);

      const transaction = options.currentTransaction();
      if (Option.isNone(transaction)) {
        return yield* new MissingSignupTransaction();
      }

      return yield* policy.claim(transaction.value, { admission, account });
    },
    Effect.catchTag(admissionErrorTags, forbidden),
    Effect.satisfiesErrorType<
      | APIError
      | OAuthStateError
      | AdmissionPersistenceError
      | InvalidSignupAccount
      | MissingSignupTransaction
    >(),
  );

  const run = Effect.runPromiseWith(options.effectContext);

  return {
    user: { create: { before: () => run(beforeUser()) } },
    account: {
      create: { before: (account: { readonly userId: string }) => run(beforeAccount(account)) },
    },
  };
};

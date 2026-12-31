import type { Database } from "@cs-grenade/db";
import type { AdmissionPersistenceError } from "./admission-repository.ts";
import type { AuthTransaction } from "./auth-transaction.ts";

import { APIError, getOAuthState } from "better-auth/api";
import { type Context, Effect, Option, Predicate, Schema } from "effect";

import { AdmissionError } from "@cs-grenade/contracts/auth";

import { layerAdmissionReader, layerAdmissionWriter } from "./admission-persistence.ts";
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

const forbidden = (error: AdmissionError) =>
  Effect.fail(new APIError("FORBIDDEN", { code: error._tag }));

const admissionFailures = {
  InviteRequired: () => forbidden(AdmissionError.cases.INVITE_REQUIRED.make({})),
  MalformedAdmission: () => forbidden(AdmissionError.cases.ADMISSION_INVALID.make({})),
  InvalidInviteSecret: () => forbidden(AdmissionError.cases.INVITE_INVALID.make({})),
  InviteUnavailable: () => forbidden(AdmissionError.cases.INVITE_INVALID.make({})),
  InvalidSetupToken: () => forbidden(AdmissionError.cases.SETUP_TOKEN_INVALID.make({})),
};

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

      return yield* Effect.provide(policy.check(admission), layerAdmissionReader(database));
    },
    Effect.catchTags({
      ...admissionFailures,
      SetupClaimed: () => forbidden(AdmissionError.cases.SETUP_CLAIMED.make({})),
    }),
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

      return yield* Effect.provide(policy.claim(admission, account), [
        layerAdmissionReader(transaction.value),
        layerAdmissionWriter(transaction.value),
      ]);
    },
    Effect.catchTags({
      ...admissionFailures,
      InviteAlreadyConsumed: () => forbidden(AdmissionError.cases.INVITE_INVALID.make({})),
      OwnershipClaimConflict: () => forbidden(AdmissionError.cases.SETUP_CLAIMED.make({})),
    }),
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

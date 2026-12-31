import type { AuthTransaction } from "./auth-transaction.ts";

import { Clock, Effect, Option, Predicate, Schema } from "effect";

import { Admission, AdmissionError, AdmissionState, UserId } from "@cs-grenade/contracts/auth";
import { InviteSecret } from "@cs-grenade/contracts/invites";

import {
  type AdmissionDatabase,
  claimOwnership,
  consumeInvite,
  findInvite,
  hasOwner,
} from "./admission-persistence.ts";
import { secretsMatch } from "./secrets.ts";
import { authOperation } from "./telemetry-names.ts";

const SignupAccount = Schema.Struct({ userId: UserId });

export class InvalidSignupAccount extends Schema.TaggedError<
  InvalidSignupAccount,
  { readonly brand: unique symbol }
>()("InvalidSignupAccount", { cause: Schema.Defect() }) {}

export const signupAccountErrors = {
  [InvalidSignupAccount.identifier]: "auth",
} as const;

const inviteInvalid = AdmissionError.cases.INVITE_INVALID.make({});

const setupClaimed = AdmissionError.cases.SETUP_CLAIMED.make({});

export const decodeAdmission = Effect.fn(authOperation("Admission.decode"))(function* (
  state: unknown,
) {
  if (!Predicate.hasProperty(state, "admission")) {
    return yield* Effect.fail(AdmissionError.cases.INVITE_REQUIRED.make({}));
  }

  const { admission } = yield* Effect.catchTag(
    Schema.decodeUnknownEffect(AdmissionState)(state),
    "SchemaError",
    () => Effect.fail(AdmissionError.cases.ADMISSION_INVALID.make({})),
  );

  return admission;
});

const requireInvite = Effect.fn(authOperation("Admission.requireInvite"))(function* (
  db: AdmissionDatabase,
  givenSecret: string,
) {
  const secret = yield* Effect.catchTag(
    Schema.decodeEffect(InviteSecret)(givenSecret),
    "SchemaError",
    () => Effect.fail(inviteInvalid),
  );
  const now = yield* Clock.currentTimeMillis;
  const invite = yield* findInvite(db, { secret, now });
  if (Option.isNone(invite)) {
    return yield* Effect.fail(inviteInvalid);
  }

  return invite.value;
});

export const admissionPolicy = (ownerSetupToken: string) => {
  const requireSetupToken = (token: string) =>
    Schema.is(Schema.NonEmptyString)(token) &&
    secretsMatch({ given: token, expected: ownerSetupToken })
      ? Effect.void
      : Effect.fail(AdmissionError.cases.SETUP_TOKEN_INVALID.make({}));

  const check = Effect.fn(authOperation("Admission.check"))(function* (
    db: AdmissionDatabase,
    admission: Admission,
  ) {
    if (Admission.guards.setup(admission)) {
      yield* requireSetupToken(admission.token);

      const claimed = yield* hasOwner(db);
      if (claimed) {
        return yield* Effect.fail(setupClaimed);
      }
    } else {
      yield* requireInvite(db, admission.secret);
    }
  });

  const claim = Effect.fn(authOperation("Admission.claim"))(function* (
    tx: AuthTransaction,
    { admission, account }: { readonly admission: Admission; readonly account: unknown },
  ) {
    const { userId } = yield* Effect.catchTag(
      Schema.decodeUnknownEffect(SignupAccount)(account),
      "SchemaError",
      (cause) => Effect.fail(new InvalidSignupAccount({ cause })),
    );

    if (Admission.guards.setup(admission)) {
      yield* requireSetupToken(admission.token);

      const claimed = yield* claimOwnership(tx, userId);
      if (!claimed) {
        return yield* Effect.fail(setupClaimed);
      }
    } else {
      const usable = yield* requireInvite(tx, admission.secret);
      const consumed = yield* consumeInvite(tx, { userId, usable });
      if (!consumed) {
        return yield* Effect.fail(inviteInvalid);
      }
    }
  });

  return { check, claim };
};

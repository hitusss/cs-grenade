import { assert, it } from "@effect/vitest";
import { deepStrictEqual } from "@effect/vitest/utils";
import { Effect, Layer } from "effect";

import { Admission, UserId } from "@cs-grenade/contracts/auth";
import { InviteId } from "@cs-grenade/contracts/invites";

import {
  AdmissionPersistenceError,
  AdmissionReader,
  AdmissionWriter,
} from "../src/admission-repository.ts";
import {
  admissionPolicy,
  decodeAdmission,
  InvalidInviteId,
  InvalidSetupToken,
  InvalidSignupAccount,
  InviteAlreadyConsumed,
  InviteRequired,
  InviteUnavailable,
  MalformedAdmission,
  OwnershipClaimConflict,
} from "../src/admission.ts";

const policy = admissionPolicy("secret");
const setup = Admission.cases.setup.make({ token: "secret" });
const invite = Admission.cases.invite.make({ inviteId: "admission-policy-test-invite" });
const inviteId = InviteId.make(invite.inviteId);
const userId = UserId.make("new");
const account = { userId };

it.effect("malformed OAuth state and blank Invite IDs are refused", () =>
  Effect.gen(function* () {
    for (const state of [null, {}]) {
      const failure = yield* Effect.flip(decodeAdmission(state));
      deepStrictEqual(failure, new InviteRequired());
    }

    const malformed = yield* Effect.flip(
      decodeAdmission({ admission: { kind: "setup", token: 42 } }),
    );
    deepStrictEqual(malformed, new MalformedAdmission());

    const blankInvite = yield* Effect.flip(
      decodeAdmission({ admission: { ...invite, inviteId: " " } }),
    );
    deepStrictEqual(blankInvite, new InvalidInviteId({ inviteId: " " }));
  }),
);

it.effect("claim validates the account and checks the setup token again before writing", () =>
  Effect.gen(function* () {
    const invalidAccount = yield* Effect.flip(policy.claim(setup, { userId: "" }));
    deepStrictEqual(invalidAccount, new InvalidSignupAccount());

    const invalidToken = yield* Effect.flip(policy.claim({ ...setup, token: "wrong" }, account));
    deepStrictEqual(invalidToken, new InvalidSetupToken());
  }).pipe(Effect.provide([Layer.mock(AdmissionReader, {}), Layer.mock(AdmissionWriter, {})])),
);

it.effect("a competing signup can win Ownership or consume the Invite after preflight", () => {
  const reader = Layer.succeed(AdmissionReader, {
    hasOwner: Effect.succeed(false),
    findInvite: (id) => Effect.succeedSome({ id, roleIds: [], expiresAt: null }),
  });

  const writer = Layer.succeed(AdmissionWriter, {
    claimOwnership: () => Effect.succeed(false),
    consumeInvite: () => Effect.succeed(false),
  });

  return Effect.gen(function* () {
    yield* policy.check(setup);

    const setupFailure = yield* Effect.flip(policy.claim(setup, account));
    deepStrictEqual(setupFailure, new OwnershipClaimConflict({ userId }));

    const admission = yield* decodeAdmission({ admission: invite });
    yield* policy.check(admission);

    const inviteFailure = yield* Effect.flip(policy.claim(admission, account));
    deepStrictEqual(inviteFailure, new InviteAlreadyConsumed({ inviteId, userId }));
  }).pipe(Effect.provide([reader, writer]));
});

it.effect("an unavailable Invite is refused before signup", () => {
  const reader = Layer.mock(AdmissionReader, { findInvite: () => Effect.succeedNone });

  return Effect.gen(function* () {
    const admission = yield* decodeAdmission({ admission: invite });

    const failure = yield* Effect.flip(policy.check(admission));
    deepStrictEqual(failure, new InviteUnavailable({ inviteId }));
  }).pipe(Effect.provide(reader));
});

it.effect("lookup failures remain infrastructure errors, not invalid Invites", () => {
  const failure = new AdmissionPersistenceError({
    operation: "AdmissionReader.findInvite",
    cause: new Error("offline"),
  });
  const reader = Layer.mock(AdmissionReader, { findInvite: () => Effect.fail(failure) });

  return Effect.gen(function* () {
    const admission = yield* decodeAdmission({ admission: invite });

    const actual = yield* Effect.flip(policy.check(admission));
    deepStrictEqual(actual, failure);
    assert.strictEqual(actual, failure);
  }).pipe(Effect.provide(reader));
});

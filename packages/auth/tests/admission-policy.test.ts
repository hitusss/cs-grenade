import { expect, it } from "@effect/vitest";
import { Effect, Layer } from "effect";

import { InviteId } from "@cs-grenade/contracts/invites";

import {
  AdmissionPersistenceError,
  AdmissionReader,
  AdmissionWriter,
} from "../src/admission-repository.ts";
import { admissionPolicy, decodeAdmission } from "../src/admission.ts";

const policy = admissionPolicy("secret");
const setup = { kind: "setup", token: "secret" } as const;
const invite = { kind: "invite", inviteId: InviteId.make("admission-policy-test-invite") } as const;
const account = { userId: "new" };

it.effect("malformed OAuth state and blank Invite IDs are refused", () =>
  Effect.gen(function* () {
    for (const state of [null, {}, { admission: { kind: "setup", token: 42 } }]) {
      expect(yield* Effect.flip(decodeAdmission(state))).toMatchObject({ code: "INVITE_REQUIRED" });
    }
    expect(
      yield* Effect.flip(decodeAdmission({ admission: { ...invite, inviteId: " " } })),
    ).toMatchObject({ code: "INVITE_INVALID" });
  }),
);

it.effect("claim validates the account and checks the setup token again before writing", () =>
  Effect.gen(function* () {
    const invalidAccount = yield* Effect.flip(policy.claim(setup, { userId: "" }));
    expect(invalidAccount._tag).toBe("InvalidSignupAccount");
    const invalidToken = yield* Effect.flip(policy.claim({ ...setup, token: "wrong" }, account));
    expect(invalidToken).toMatchObject({ code: "SETUP_TOKEN_INVALID" });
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
    expect(yield* Effect.flip(policy.claim(setup, account))).toMatchObject({
      code: "SETUP_CLAIMED",
    });
    yield* policy.check(invite);
    expect(yield* Effect.flip(policy.claim(invite, account))).toMatchObject({
      code: "INVITE_INVALID",
    });
  }).pipe(Effect.provide([reader, writer]));
});

it.effect("lookup failures remain infrastructure errors, not invalid Invites", () => {
  const failure = new AdmissionPersistenceError({
    operation: "AdmissionReader.findInvite",
    cause: new Error("offline"),
  });
  const reader = Layer.mock(AdmissionReader, { findInvite: () => Effect.fail(failure) });
  return Effect.gen(function* () {
    expect(yield* Effect.flip(policy.check(invite))).toBe(failure);
  }).pipe(Effect.provide(reader));
});

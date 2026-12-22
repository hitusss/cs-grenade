import { Clock, Data, Effect, Option, Predicate, Schema } from "effect";

import { Admission, AdmissionState, UserId } from "@cs-grenade/contracts/auth";
import { InviteId } from "@cs-grenade/contracts/invites";

import { AdmissionReader, AdmissionWriter } from "./admission-repository.ts";
import { secretsMatch } from "./secrets.ts";
import { authOperation } from "./telemetry-names.ts";

export class InviteRequired extends Data.TaggedError("InviteRequired") {}

export class MalformedAdmission extends Data.TaggedError("MalformedAdmission") {}

export class InvalidInviteId extends Data.TaggedError("InvalidInviteId")<{
  readonly inviteId: string;
}> {}

export class InviteUnavailable extends Data.TaggedError("InviteUnavailable")<{
  readonly inviteId: InviteId;
}> {}

export class InviteAlreadyConsumed extends Data.TaggedError("InviteAlreadyConsumed")<{
  readonly inviteId: InviteId;
  readonly userId: UserId;
}> {}

export class SetupClaimed extends Data.TaggedError("SetupClaimed") {}

export class OwnershipClaimConflict extends Data.TaggedError("OwnershipClaimConflict")<{
  readonly userId: UserId;
}> {}

export class InvalidSetupToken extends Data.TaggedError("InvalidSetupToken") {}

const account = Schema.Struct({ userId: UserId });

export class InvalidSignupAccount extends Schema.TaggedError<
  InvalidSignupAccount,
  { readonly brand: unique symbol }
>()("InvalidSignupAccount", {}) {}

export const decodeAdmission = Effect.fn(authOperation("Admission.decode"))(function* (
  state: unknown,
) {
  if (!Predicate.hasProperty(state, "admission")) {
    return yield* new InviteRequired();
  }

  const { admission } = yield* Effect.catchTag(
    Schema.decodeUnknownEffect(AdmissionState)(state),
    "SchemaError",
    () => Effect.fail(new MalformedAdmission()),
  );

  if (Admission.guards.setup(admission)) {
    return admission;
  } else {
    const inviteId = yield* Effect.catchTag(
      Schema.decodeEffect(InviteId)(admission.inviteId),
      "SchemaError",
      () => Effect.fail(new InvalidInviteId({ inviteId: admission.inviteId })),
    );

    return { kind: admission.kind, inviteId };
  }
});

type ValidatedAdmission = Effect.Success<ReturnType<typeof decodeAdmission>>;

const requireInvite = Effect.fn(authOperation("Admission.requireInvite"))(function* (
  inviteId: InviteId,
) {
  const reader = yield* AdmissionReader;
  const now = yield* Clock.currentTimeMillis;
  const invite = yield* reader.findInvite(inviteId, now);
  if (Option.isNone(invite)) {
    return yield* new InviteUnavailable({ inviteId });
  }

  return invite.value;
});

export const admissionPolicy = (ownerSetupToken: string) => {
  const requireSetupToken = (token: string) =>
    Schema.is(Schema.NonEmptyString)(token) &&
    secretsMatch({ given: token, expected: ownerSetupToken })
      ? Effect.void
      : Effect.fail(new InvalidSetupToken());

  const check = Effect.fn(authOperation("Admission.check"))(function* (
    admission: ValidatedAdmission,
  ) {
    if (Admission.guards.setup(admission)) {
      yield* requireSetupToken(admission.token);

      const reader = yield* AdmissionReader;
      const hasOwner = yield* reader.hasOwner;
      if (hasOwner) {
        return yield* new SetupClaimed();
      }
    } else {
      yield* requireInvite(admission.inviteId);
    }
  });

  const claim = Effect.fn(authOperation("Admission.claim"))(function* (
    admission: ValidatedAdmission,
    input: unknown,
  ) {
    const { userId } = yield* Effect.catchTag(
      Schema.decodeUnknownEffect(account)(input),
      "SchemaError",
      () => Effect.fail(new InvalidSignupAccount()),
    );

    const writer = yield* AdmissionWriter;
    if (Admission.guards.setup(admission)) {
      yield* requireSetupToken(admission.token);

      const claimed = yield* writer.claimOwnership(userId);
      if (!claimed) {
        return yield* new OwnershipClaimConflict({ userId });
      }
    } else {
      const usable = yield* requireInvite(admission.inviteId);
      const consumed = yield* writer.consumeInvite(userId, usable);
      if (!consumed) {
        return yield* new InviteAlreadyConsumed({ inviteId: admission.inviteId, userId });
      }
    }
  });

  return { check, claim };
};

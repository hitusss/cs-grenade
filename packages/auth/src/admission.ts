import { createHash, timingSafeEqual } from "node:crypto";
import { Clock, Effect, Option, Schema } from "effect";

import { AdmissionError, AdmissionState, UserId } from "@cs-grenade/contracts/auth";
import { InviteId } from "@cs-grenade/contracts/invites";

import { AdmissionReader, AdmissionWriter } from "./admission-repository.ts";
import { authOperation } from "./telemetry-names.ts";

export class AdmissionRefused extends Schema.TaggedError<
  AdmissionRefused,
  { readonly brand: unique symbol }
>()("AdmissionRefused", {
  code: AdmissionError,
}) {}

const sha256 = (value: string) => createHash("sha256").update(value).digest();

export const secretsMatch = (given: string, expected: string): boolean =>
  timingSafeEqual(sha256(given), sha256(expected));

const account = Schema.Struct({ userId: UserId });

class InvalidSignupAccount extends Schema.TaggedError<
  InvalidSignupAccount,
  { readonly brand: unique symbol }
>()("InvalidSignupAccount", {}) {}

export const decodeAdmission = Effect.fn(authOperation("Admission.decode"))(function* (
  state: unknown,
) {
  const { admission } = yield* Schema.decodeUnknownEffect(AdmissionState)(state).pipe(
    Effect.mapError(() => new AdmissionRefused({ code: "INVITE_REQUIRED" })),
  );
  if (admission.kind === "setup") return admission;
  const inviteId = yield* InviteId.makeEffect(admission.inviteId).pipe(
    Effect.mapError(() => new AdmissionRefused({ code: "INVITE_INVALID" })),
  );
  return { kind: admission.kind, inviteId };
});

type Admission = Effect.Success<ReturnType<typeof decodeAdmission>>;

const requireInvite = Effect.fn(authOperation("Admission.requireInvite"))(function* (
  inviteId: InviteId,
) {
  const reader = yield* AdmissionReader;
  const usable = yield* reader.findInvite(inviteId, yield* Clock.currentTimeMillis);
  if (Option.isNone(usable)) return yield* new AdmissionRefused({ code: "INVITE_INVALID" });
  return usable.value;
});

export const admissionPolicy = (ownerSetupToken: string) => {
  const requireSetupToken = (token: string) =>
    Schema.is(Schema.NonEmptyString)(token) && secretsMatch(token, ownerSetupToken)
      ? Effect.void
      : Effect.fail(new AdmissionRefused({ code: "SETUP_TOKEN_INVALID" }));

  const check = Effect.fn(authOperation("Admission.check"))(function* (admission: Admission) {
    if (admission.kind === "setup") {
      yield* requireSetupToken(admission.token);
      const reader = yield* AdmissionReader;
      if (yield* reader.hasOwner) return yield* new AdmissionRefused({ code: "SETUP_CLAIMED" });
      return;
    }
    yield* requireInvite(admission.inviteId);
  });

  const claim = Effect.fn(authOperation("Admission.claim"))(function* (
    admission: Admission,
    input: unknown,
  ) {
    const { userId } = yield* Schema.decodeUnknownEffect(account)(input).pipe(
      Effect.mapError(() => new InvalidSignupAccount()),
    );
    const writer = yield* AdmissionWriter;
    if (admission.kind === "setup") {
      yield* requireSetupToken(admission.token);
      if (!(yield* writer.claimOwnership(userId))) {
        return yield* new AdmissionRefused({ code: "SETUP_CLAIMED" });
      }
      return;
    }
    const usable = yield* requireInvite(admission.inviteId);
    if (!(yield* writer.consumeInvite(userId, usable))) {
      return yield* new AdmissionRefused({ code: "INVITE_INVALID" });
    }
  });

  return { check, claim };
};

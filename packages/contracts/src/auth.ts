import { Schema } from "effect";

export const UserId = Schema.NonEmptyString.check(Schema.isTrimmed()).pipe(Schema.brand("UserId"));
export type UserId = typeof UserId.Type;

export const Admission = Schema.Union([
  Schema.Struct({ kind: Schema.tag("invite"), inviteId: Schema.String }),
  Schema.Struct({ kind: Schema.tag("setup"), token: Schema.String }),
]).pipe(Schema.toTaggedUnion("kind"));
export type Admission = typeof Admission.Type;

export const AdmissionState = Schema.Struct({ admission: Admission });
export interface AdmissionState extends Schema.Schema.Type<typeof AdmissionState> {}

export const admissionErrors = {
  inviteRequired: "INVITE_REQUIRED",
  inviteInvalid: "INVITE_INVALID",
  setupClaimed: "SETUP_CLAIMED",
  setupTokenInvalid: "SETUP_TOKEN_INVALID",
} as const;
export const AdmissionError = Schema.Literals([
  admissionErrors.inviteRequired,
  admissionErrors.inviteInvalid,
  admissionErrors.setupClaimed,
  admissionErrors.setupTokenInvalid,
]);
export type AdmissionError = typeof AdmissionError.Type;

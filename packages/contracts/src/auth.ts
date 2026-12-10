import * as Schema from "effect/Schema";

export const Admission = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("invite"), inviteId: Schema.String }),
  Schema.Struct({ kind: Schema.Literal("setup"), token: Schema.String }),
]);
export type Admission = typeof Admission.Type;

export const AdmissionState = Schema.Struct({ admission: Admission });
export type AdmissionState = typeof AdmissionState.Type;

/** Error codes the sign-in callback adds to its error URL as `?error=` when it refuses a signup. */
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

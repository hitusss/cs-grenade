import { Schema } from "effect";

export const UserId = Schema.NonEmptyString.pipe(
  Schema.check(Schema.isTrimmed()),
  Schema.brand("UserId"),
);
export type UserId = typeof UserId.Type;

export const Admission = Schema.Union([
  Schema.Struct({ kind: Schema.tag("invite"), inviteId: Schema.String }),
  Schema.Struct({ kind: Schema.tag("setup"), token: Schema.String }),
]).pipe(Schema.toTaggedUnion("kind"));
export type Admission = typeof Admission.Type;

export const AdmissionState = Schema.Struct({ admission: Admission });
export interface AdmissionState extends Schema.Schema.Type<typeof AdmissionState> {}

export const AdmissionError = Schema.TaggedUnion({
  INVITE_REQUIRED: {},
  ADMISSION_INVALID: {},
  INVITE_INVALID: {},
  SETUP_CLAIMED: {},
  SETUP_TOKEN_INVALID: {},
});
export type AdmissionError = typeof AdmissionError.Type;

export class SignInRequired extends Schema.TaggedError<
  SignInRequired,
  { readonly brand: unique symbol }
>()("SignInRequired", {}, { httpApiStatus: 401 }) {}

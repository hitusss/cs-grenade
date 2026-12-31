import { Schema } from "effect";

export const ZeroCacheFailure = Schema.TaggedUnion({
  UserMissing: {},
  ContainerMissing: {},
  ImageMissing: {},
  InspectionFailed: { cause: Schema.Defect() },
  PortUnavailable: { cause: Schema.Defect() },
  StartupTimedOut: {},
  ForwardFailed: { cause: Schema.Defect() },
  StartFailed: { cause: Schema.Defect() },
  StopFailed: { cause: Schema.Defect() },
  IdleTimeoutFailed: { cause: Schema.Defect() },
  ProbeFailed: { cause: Schema.Defect() },
});
export type ZeroCacheFailure = typeof ZeroCacheFailure.Type;

export class ZeroCacheError extends Schema.TaggedError<
  ZeroCacheError,
  { readonly brand: unique symbol }
>()("ZeroCacheError", {
  reason: ZeroCacheFailure,
}) {}

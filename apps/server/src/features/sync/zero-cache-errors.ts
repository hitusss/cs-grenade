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

export const zeroCacheFailureMessages = {
  UserMissing:
    "Sync connection failed because the request names no signed-in user. Check that the Server forwards the user ID to zero-cache.",
  ContainerMissing:
    "Sync connection failed because zero-cache has no container. Check the container binding.",
  ImageMissing:
    "Sync connection failed because the container has no zero-cache image. Check the images attached to the Durable Object class.",
  InspectionFailed:
    "Sync connection failed because the container status could not be read. Inspect the zero-cache container logs.",
  PortUnavailable:
    "Sync connection failed because the zero-cache port is unavailable. Check port 4848 on the container.",
  StartupTimedOut:
    "Sync connection failed because zero-cache did not become ready within a minute. Inspect the container startup logs.",
  ForwardFailed:
    "Sync connection failed because the request could not reach the zero-cache container. Inspect the container logs.",
  StartFailed:
    "Sync connection failed because the zero-cache container could not start. Inspect the container startup logs.",
  StopFailed: "The outdated zero-cache container could not be stopped. Check the container status.",
  IdleTimeoutFailed:
    "Sync connection failed because the container idle timeout could not be set. Inspect the container logs.",
  ProbeFailed:
    "Sync connection failed because the zero-cache readiness probe failed. Check whether the container is listening on port 4848.",
} satisfies globalThis.Record<ZeroCacheFailure["_tag"], string>;

import type { ZeroCacheFailure } from "./zero-cache-errors.ts";

import { Duration } from "effect";

import { startupDeadline, zeroPort } from "./container-settings.ts";

const refusedConnections = "sync.connection.refusals";
const refusal = "sync.refusal.reason";

export const batchOperations = {
  query: "Sync.queryBatch",
  mutate: "Sync.mutateBatch",
} as const;

export const operations = { ...batchOperations, forward: "ZeroCache.forward" } as const;

export const messages = {
  syncFailed:
    "Sync batch failed because Zero encountered an internal error. Inspect the batch trace.",
  syncDatabaseFailed:
    "Sync batch failed because a database operation failed. Inspect the database operation in the batch trace.",
  syncTimedOut:
    "Sync didn't complete before the timeout. Check the batch trace for slow operations.",
  mutationOperationFailed:
    "Mutation failed because one of its sync operations failed. Inspect the reported operation and error code.",
  mutationDefect:
    "Mutation failed because its mutator hit an unexpected error. Inspect the mutator in the batch trace.",
  mutationNotCommitted:
    "Mutation failed because its database transaction didn't complete. Check PostgreSQL for refused or aborted transactions.",
  mutationError:
    "Mutation processing encountered an error in Zero. Inspect the mutation batch trace.",
} as const;

export const metrics = {
  syncBatchFailures: "sync.batch.failures",
  syncFailures: "sync.failures",
  mutationFailures: "sync.mutation.failures",
  refusedConnections,
} as const;

export const fields = {
  syncKind: "sync.kind",
  syncFailureCount: "sync.failures.count",
  syncRepeatCount: "sync.repeats.count",
  mutation: "sync.mutation",
  rejection: "sync.rejection",
  refusal,
} as const;

export const zeroCache = {
  operations: {
    proxy: "ZeroCache.proxy",
    waitUntilListening: "ZeroCache.waitUntilListening",
    ensureRunning: "ZeroCache.ensureRunning",
    startContainer: "ZeroCache.startContainer",
    stopOutdated: "ZeroCache.stopOutdated",
    probe: "ZeroCache.probe",
  },
  messages: {
    starting: "Starting zero-cache",
    stoppingOutdated: "Stopping zero-cache because its image or settings are outdated",
    outdatedNotStopped:
      "Zero-cache may still run an older image or older settings because it could not be checked or stopped. Check the container status.",
    allocationFailed:
      "Zero-cache stopped before the idle timeout could be set. Check the container logs.",
    idleTimeoutNotRenewed:
      "Zero-cache may stop early because its idle timeout could not be renewed. Check the container logs.",
  },
  metrics: {
    starts: "zero.container.starts",
    readiness: "zero.readiness.duration",
    refusedConnections,
  },
  fields: {
    coldStart: "zero.cold_start",
    refusal,
  },
  failureMessages: {
    UserMissing:
      "Sync connection failed because the request names no signed-in user. Check that the Server forwards the user ID to zero-cache.",
    ContainerMissing:
      "Sync connection failed because zero-cache has no container. Check the container binding.",
    ImageMissing:
      "Sync connection failed because the container has no zero-cache image. Check the images attached to the Durable Object class.",
    InspectionFailed:
      "Sync connection failed because the container status could not be read. Inspect the zero-cache container logs.",
    PortUnavailable: `Sync connection failed because the zero-cache port is unavailable. Check port ${zeroPort} on the container.`,
    StartupTimedOut: `Sync connection failed because zero-cache didn't become ready within ${Duration.toSeconds(startupDeadline)} seconds. Inspect the container startup logs.`,
    ForwardFailed:
      "Sync connection failed because the request could not reach the zero-cache container. Inspect the container logs.",
    StartFailed:
      "Sync connection failed because the zero-cache container could not start. Inspect the container startup logs.",
    StopFailed:
      "The outdated zero-cache container could not be stopped. Check the container status.",
    IdleTimeoutFailed:
      "Sync connection failed because the container idle timeout could not be set. Inspect the container logs.",
    ProbeFailed: `Sync connection failed because the zero-cache readiness probe failed. Check whether the container is listening on port ${zeroPort}.`,
  } satisfies globalThis.Record<ZeroCacheFailure["_tag"], string>,
} as const;

export const failureMessages = {
  SyncError:
    "Sync request failed because Zero could not process the batch. Inspect the batch trace.",
  SyncForwardFailed:
    "Sync connection failed because the request could not be forwarded to zero-cache. Check the zero-cache trace.",
} as const;

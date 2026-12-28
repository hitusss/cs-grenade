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
    "Sync did not complete before the timeout. Check the batch trace for slow operations.",
  mutationError:
    "Mutation processing encountered an error in Zero. Inspect the mutation batch trace.",
} as const;

export const metrics = {
  syncDuration: "sync.batch.duration",
  syncOperations: "sync.operations",
  syncBatchFailures: "sync.batch.failures",
  syncFailures: "sync.failures",
  syncRepeats: "sync.repeats",
} as const;

export const fields = {
  syncKind: "sync.kind",
  syncFailureCount: "sync.failures.count",
  syncRepeatCount: "sync.repeats.count",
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
  },
  fields: {
    coldStart: "zero.cold_start",
  },
} as const;

export const failureMessages = {
  SyncError:
    "Sync request failed because Zero could not process the batch. Inspect the batch trace.",
  SyncForwardFailed:
    "Sync connection failed because the request could not be forwarded to zero-cache. Check the zero-cache trace.",
} as const;

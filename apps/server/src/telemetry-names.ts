export const operations = {
  scheduledCleanup: "Media.scheduledCleanup",
  auth: "Auth.handle",
  session: "Auth.userID",
  access: "MemberAccess.load",
  setup: "Ownership.setupStatus",
  invite: "InviteRepository.findUsable",
  query: "Sync.queryBatch",
  mutate: "Sync.mutateBatch",
  upload: "Media.upload",
  download: "Media.download",
  visibleMedia: "Media.visible",
  forward: "ZeroCache.forward",
  cleanup: "Media.cleanUpUnused",
  put: "MediaStore.put",
  head: "MediaStore.head",
  get: "MediaStore.get",
  delete: "MediaStore.delete",
  record: "MediaRecords.record",
  find: "MediaRecords.find",
  pendingDeletions: "MediaRecords.pendingDeletions",
  forgetUnused: "MediaRecords.forgetUnused",
  acknowledgeDeletion: "MediaRecords.acknowledgeDeletion",
} as const;

export const messages = {
  slowOperation: "Slow dependency operation",
  cleanupFailed: "Media cleanup failed",
  cleanedUp: "Cleaned up unused media",
  authError: "Authentication provider error",
  syncFailed: "Sync callback failed",
  mutationError: "Zero mutation processing error",
};

export const metrics = {
  databaseDuration: "db.client.operation.duration",
  mediaDuration: "media.operation.duration",
  authSessions: "auth.session.lookups",
  syncDuration: "sync.batch.duration",
  syncOperations: "sync.operations",
  syncBatchFailures: "sync.batch.failures",
  syncFailures: "sync.failures",
  deleted: "media.deleted",
  cleanupRuns: "media.cleanup.runs",
  deletionRetries: "media.deletion.retries",
  deferredDeletions: "media.deletion.deferred",
} as const;

export const fields = {
  operation: "operation",
  outcome: "outcome",
  deleted: metrics.deleted,
  mediaKind: "media.kind",
  mediaBytes: "media.bytes",
  syncKind: "sync.kind",
  syncFailures: metrics.syncFailures,
} as const;

export const zeroMetrics = {
  starts: "zero.container.starts",
  readiness: "zero.readiness.duration",
} as const;

export const zeroFields = {
  coldStart: "zero.cold_start",
} as const;

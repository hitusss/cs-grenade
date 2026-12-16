import { database } from "@cs-grenade/observability/dependency";

export const operations = {
  scheduledCleanup: "Media.scheduledCleanup",
  auth: "Auth.handle",
  session: "Auth.userID",
  access: "MemberAccess.load",
  setup: "Ownership.setupStatus",
  preview: "Invites.preview",
  invite: "InviteRepository.findUsable",
  query: "Sync.queryBatch",
  mutate: "Sync.mutateBatch",
  upload: "Media.upload",
  uploadRequest: "Media.uploadRequest",
  signedInUser: "Media.signedInUser",
  download: "Media.download",
  visibleMedia: "Media.visible",
  forward: "ZeroCache.forward",
  cleanup: "Media.cleanUpUnused",
  deletePage: "Media.deletePage",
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
  cleanupFailed: "Media cleanup failed",
  cleanedUp: "Cleaned up unused media",
  authError: "Authentication provider error",
  syncFailed: "Sync callback failed",
  mutationError: "Zero mutation processing error",
} as const;

export const metrics = {
  databaseDuration: database.metric,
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
  authSession: "auth.session",
  deletedCount: "media.deleted.count",
  mediaKind: "media.kind",
  mediaBytes: "media.bytes",
  syncKind: "sync.kind",
  syncFailureCount: "sync.failures.count",
} as const;

export const zeroCache = {
  operations: {
    proxy: "ZeroCache.proxy",
    waitUntilListening: "ZeroCache.waitUntilListening",
    ensureRunning: "ZeroCache.ensureRunning",
    startContainer: "ZeroCache.startContainer",
    probe: "ZeroCache.probe",
  },
  messages: {
    starting: "Starting zero-cache",
    allocationFailed: "Zero-cache stopped during startup",
  },
  metrics: {
    starts: "zero.container.starts",
    readiness: "zero.readiness.duration",
  },
  fields: {
    coldStart: "zero.cold_start",
  },
} as const;

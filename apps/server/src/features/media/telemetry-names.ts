export const databaseOperations = {
  record: "MediaRecords.record",
  find: "MediaRecords.find",
  pendingDeletions: "MediaRecords.pendingDeletions",
  forgetUnused: "MediaRecords.forgetUnused",
  acknowledgeDeletion: "MediaRecords.acknowledgeDeletion",
} as const;

export const storeOperations = {
  put: "MediaStore.put",
  head: "MediaStore.head",
  get: "MediaStore.get",
  delete: "MediaStore.delete",
} as const;

export const operations = {
  ...databaseOperations,
  ...storeOperations,
  upload: "Media.upload",
  uploadRequest: "Media.uploadRequest",
  download: "Media.download",
  visibleMedia: "Media.visible",
  scheduledCleanup: "Media.scheduledCleanup",
  cleanup: "Media.cleanUpUnused",
  deletePage: "Media.deletePage",
} as const;

export const messages = {
  cleanupFailed:
    "Media cleanup stopped unexpectedly. Inspect the cleanup trace for the last operation.",
  cleanupInterrupted:
    "Media cleanup was interrupted before completion. Check the pending deletions.",
  cleanupConfigurationFailed:
    "Media cleanup could not load the database configuration. Check the database connection settings.",
  pendingDeletionsFailed:
    "Media cleanup stopped because the database could not return pending deletions. Inspect the pending deletions query.",
  forgetUnusedFailed:
    "Media cleanup stopped because the database could not queue unused media for deletion. Inspect the cleanup transaction.",
  acknowledgmentFailed:
    "Media cleanup could not confirm file deletion because the database update failed. Check the pending deletions.",
  cleanupRecordsFailed:
    "Media cleanup could not process the database records. Inspect the database operation in the cleanup trace.",
  deletionRetriesExhausted:
    "Media cleanup stopped because temporary storage errors persisted after retries. Check the pending deletions.",
  deletionFailed:
    "Media cleanup left deletions pending because storage could not delete some files. Inspect the pending deletions.",
  cleanedUp: "Cleaned up unused media",
} as const;

export const metrics = {
  mediaDuration: "media.operation.duration",
  deleted: "media.deleted",
  cleanupRuns: "media.cleanup.runs",
  deletionRetries: "media.deletion.retries",
  deferredDeletions: "media.deletion.deferred",
} as const;

export const fields = {
  deletedCount: "media.deleted.count",
  mediaKind: "media.kind",
  mediaBytes: "media.bytes",
} as const;

export const failureMessages = {
  MediaRecordsError:
    "Media request failed because the database operation failed. Inspect the media records operation in the request trace.",
  MediaStoreError:
    "Media request failed because the storage operation failed. Inspect the storage operation in the request trace.",
} as const;

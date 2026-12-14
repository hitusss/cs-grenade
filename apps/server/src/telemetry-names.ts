export const operations = {
  scheduledCleanup: "scheduled.mediaCleanup",
  auth: "Auth.handle",
  session: "Auth.userID",
  access: "MemberAccess.load",
  setup: "setupStatus",
  invite: "invites.preview",
  query: "syncQuery",
  mutate: "syncMutate",
  upload: "media.upload",
  download: "media.download",
  cleanup: "media.cleanUpUnused",
  put: "MediaStore.put",
  head: "MediaStore.head",
  get: "MediaStore.get",
  delete: "MediaStore.delete",
  record: "MediaRecords.record",
  find: "MediaRecords.find",
  forgetUnused: "MediaRecords.forgetUnused",
};

export const messages = {
  cleanupFailed: "Media cleanup failed",
  cleanedUp: "Cleaned up unused media",
  authError: "Authentication provider error",
  syncFailed: "Sync callback failed",
  mutationError: "Zero mutation processing error",
};

export const metrics = {
  syncFailures: "sync.failures",
  deleted: "media.deleted",
  cleanupRuns: "media.cleanup.runs",
} as const;

export const fields = {
  outcome: "outcome",
  deleted: metrics.deleted,
  mediaKind: "media.kind",
  mediaBytes: "media.bytes",
  syncKind: "sync.kind",
  syncFailures: metrics.syncFailures,
} as const;

export const zeroFields = {
  coldStart: "zero.cold_start",
} as const;

export const browser = {
  metrics: {
    LCP: "browser.lcp",
    INP: "browser.inp",
    CLS: "browser.cls",
    exceptions: "browser.exceptions",
    mutationFailures: "browser.mutation.failures",
    uploadFailures: "browser.upload.failures",
    conversion: "browser.media.conversion.duration",
    conversionFailures: "browser.media.conversion.failures",
    sync: "browser.zero.connect.duration",
    media: "browser.media.resource.duration",
    mediaFailures: "browser.media.resource.failures",
    refusedReports: "browser.reports.refused",
  },
  fields: {
    page: "browser.page",
    exceptionSource: "browser.exception.source",
    conversionFormat: "media.conversion.format",
    mediaInitiator: "media.initiator",
    mediaKind: "media.kind",
    syncPhase: "zero.connect.phase",
    mutationPhase: "mutation.phase",
  },
  messages: {
    error:
      "Browser exception: a script failed. Inspect the reported error type, page and script location.",
    rejection:
      "Browser exception: a promise was rejected without a handler. Inspect the reported error type, page and script location.",
    react:
      "Browser exception: React caught a route rendering error. Inspect the reported error type, page and script location.",
    limiterUnavailable:
      "Browser telemetry was refused because its rate limiter failed. Check the BROWSER_LIMIT binding and Cloudflare's status.",
  },
} as const;

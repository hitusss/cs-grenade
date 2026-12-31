export const browser = {
  metrics: {
    LCP: "browser.lcp",
    INP: "browser.inp",
    CLS: "browser.cls",
    exceptions: "browser.exceptions",
    mutationFailures: "browser.mutation.failures",
    connection: "browser.zero.connection.states",
    conversion: "browser.media.conversion.duration",
    sync: "browser.zero.connect.duration",
    media: "browser.media.resource.duration",
  },
  fields: {
    page: "browser.page",
    exceptionSource: "browser.exception.source",
    conversionFormat: "media.conversion.format",
    mediaInitiator: "media.initiator",
    mediaDelivery: "media.delivery",
    syncPhase: "zero.connect.phase",
    connectionState: "zero.connection.state",
  },
  messages: {
    error: "Browser exception: a script failed. Inspect the reported error type and page.",
    rejection:
      "Browser exception: a promise was rejected without a handler. Inspect the reported error type and page.",
    react:
      "Browser exception: React caught a route rendering error. Inspect the reported error type and page.",
    limiterUnavailable:
      "Browser telemetry was refused because its rate limiter failed. Check the BROWSER_LIMIT binding and Cloudflare's status.",
  },
} as const;

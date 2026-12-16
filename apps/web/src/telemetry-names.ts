export const web = {
  operations: {
    render: "Web.render",
    forward: "Web.forward",
  },
} as const;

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
    exceptionSource: "browser.exception.source",
    conversionFormat: "media.conversion.format",
    mediaInitiator: "media.initiator",
    mediaDelivery: "media.delivery",
    syncPhase: "zero.connect.phase",
    connectionState: "zero.connection.state",
  },
  messages: {
    exception: "Browser exception",
  },
} as const;

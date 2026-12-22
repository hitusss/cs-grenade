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
    error: "Browser exception: a script or resource failed. Check the browser console.",
    rejection:
      "Browser exception: a promise was rejected without a handler. Check the browser console.",
    react: "Browser exception: React caught a route rendering error. Check the browser console.",
  },
} as const;

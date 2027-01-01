export const web = {
  operations: { forward: "Web.forward" },
  fields: { serverWait: "server.wait_ms" },
  messages: {
    serverStalled:
      "API request waited at least one second between Web and Server. Check server.cold_start on the server.fetch span of the request trace.",
  },
} as const;

import { expect, test } from "vite-plus/test";

import { workerObservability } from "../src/observability.ts";

test("Cloudflare retains console diagnostics without invocation logs or traces", () => {
  expect(workerObservability).toEqual({
    enabled: true,
    logs: { enabled: true, invocationLogs: false },
    traces: { enabled: false },
  });
});

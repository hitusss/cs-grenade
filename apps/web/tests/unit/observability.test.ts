import { expect, test, vi } from "vite-plus/test";

import { collectBrowserTelemetry } from "@/features/observability/collect";

const origin = "https://web.test";
const dataset = { name: "test", url: "https://edge.test" };
const config = { stage: "test", traceRatio: 1, logs: dataset, traces: dataset, metrics: dataset };
const valid = { type: "exception", kind: "error" };

async function collect(events: unknown, from = origin, success: boolean | Error = true) {
  const body = JSON.stringify(events);
  const request = new Request(`${origin}/api/telemetry/browser`, {
    method: "POST",
    headers: {
      origin: from,
      "content-type": "application/json",
      "content-length": String(body.length),
    },
    body,
  });
  const waitUntil = vi.fn();
  const response = await collectBrowserTelemetry(
    request,
    {
      AXIOM: config,
      AXIOM_INGEST_TOKEN: "test",
      BROWSER_LIMIT: {
        limit: () =>
          success instanceof Error ? Promise.reject(success) : Promise.resolve({ success }),
      },
    },
    { waitUntil },
  );
  expect(waitUntil).not.toHaveBeenCalled();
  return response.status;
}

test("browser telemetry rejects cross-origin, oversized and throttled reports before export", async () => {
  expect(await collect([valid], "https://other.test")).toBe(403);
  expect(await collect([valid], origin, false)).toBe(429);
  expect(await collect([valid], origin, new Error("offline"))).toBe(503);
  expect(await collect(["x".repeat(4096)])).toBe(413);
});

test("only complete batches of bounded fields reach exporters", async () => {
  for (const batch of [
    [],
    Array.from({ length: 17 }, () => valid),
    [valid, { ...valid, message: "private-canary" }],
    [{ type: "connection", state: "private-canary" }],
    [{ type: "CLS", value: -1 }],
    [{ type: "INP", value: 3_600_001 }],
  ]) {
    expect(await collect(batch)).toBe(400);
  }
});

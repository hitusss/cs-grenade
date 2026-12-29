import { Array } from "effect";
import { expect, test, vi } from "vite-plus/test";

import { collectBrowserTelemetry } from "@/features/observability/collect";

const origin = "https://web.test";
const dataset = { name: "test", url: "https://edge.test" };
const config = { stage: "test", traceRatio: 1, logs: dataset, traces: dataset, metrics: dataset };
const valid = { type: "exception", kind: "error", name: "TypeError", page: "/maps/$mapId" };

async function collect(
  events: unknown,
  {
    from = origin,
    success = true,
  }: { readonly from?: string; readonly success?: boolean | Error } = {},
) {
  const body = JSON.stringify(events);
  const request = new globalThis.Request(`${origin}/api/telemetry/browser`, {
    method: "POST",
    headers: {
      origin: from,
      "content-type": "application/json",
      "content-length": globalThis.String(body.length),
    },
    body,
  });
  const waitUntil = vi.fn();
  const response = await collectBrowserTelemetry(request, {
    env: {
      AXIOM: config,
      AXIOM_INGEST_TOKEN: "test",
      BROWSER_LIMIT: {
        limit: () =>
          success instanceof Error ? Promise.reject(success) : Promise.resolve({ success }),
      },
    },
    lifetime: { waitUntil },
  });
  expect(waitUntil).not.toHaveBeenCalled();

  return response.status;
}

test("browser telemetry rejects cross-origin, oversized and throttled reports before export", async () => {
  expect(await collect([valid], { from: "https://other.test" })).toBe(403);
  expect(await collect([valid], { success: false })).toBe(429);
  expect(await collect([valid], { success: new Error("offline") })).toBe(503);
  expect(await collect(["x".repeat(4096)])).toBe(413);
});

test("only complete batches of bounded fields reach exporters", async () => {
  for (const batch of [
    [],
    Array.replicate(valid, 17),
    [valid, { ...valid, message: "private-canary" }],
    [{ ...valid, name: "private-canary" }],
    [{ ...valid, page: "/maps/private-canary" }],
    [{ type: "connection", state: "private-canary" }],
    [{ type: "media", initiator: "img", delivery: "cache", durationMs: 2, url: "private-canary" }],
    [{ type: "sync", phase: "private-canary", durationMs: 2 }],
    [{ type: "CLS", page: "/", value: -1 }],
    [{ type: "INP", page: "/", value: 3_600_001 }],
  ]) {
    expect(await collect(batch)).toBe(400);
  }
});

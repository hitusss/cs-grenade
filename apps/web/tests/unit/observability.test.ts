import { Array } from "effect";
import { afterEach, expect, test, vi } from "vite-plus/test";

import { collectBrowserTelemetry } from "@/features/observability/collect";

const origin = "https://web.test";
const dataset = { name: "test", url: "https://edge.test" };
const config = { stage: "test", traceRatio: 1, logs: dataset, traces: dataset, metrics: dataset };
const frame = "map-page-BhwqiASv.js:12:3456";
const valid = {
  type: "exception",
  kind: "error",
  name: "TypeError",
  page: "/maps/$mapId",
  frames: [frame],
};

async function send(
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
  const pending: Promise<unknown>[] = [];
  const response = await collectBrowserTelemetry(request, {
    env: {
      AXIOM: config,
      AXIOM_INGEST_TOKEN: "test",
      BROWSER_LIMIT: {
        limit: () =>
          success instanceof Error ? Promise.reject(success) : Promise.resolve({ success }),
      },
    },
    lifetime: { waitUntil: (promise: Promise<unknown>) => pending.push(promise) },
  });

  return { status: response.status, pending };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

test("browser telemetry rejects cross-origin, oversized and throttled reports before export", async () => {
  expect(await send([valid], { from: "https://other.test" })).toEqual({ status: 403, pending: [] });
  expect(await send([valid], { success: false })).toEqual({ status: 429, pending: [] });
  expect(await send(["x".repeat(8192)])).toEqual({ status: 413, pending: [] });
});

const captureExports = () => {
  const exported: string[] = [];
  vi.stubGlobal("fetch", async (...args: Parameters<typeof fetch>) => {
    const request = new globalThis.Request(...args);
    const body = await request.arrayBuffer();
    exported.push(Buffer.from(body).toString("latin1"));

    return new Response(null);
  });

  return exported;
};

test("a browser exception is logged with where in our scripts it happened", async () => {
  const exported = captureExports();

  const { status, pending } = await send([valid]);
  expect(status).toBe(204);
  await Promise.all(pending);

  const logged = Array.filter(exported, (body) => body.includes(frame));
  expect(logged).toHaveLength(1);
  expect(logged[0]).toContain("Browser exception: a script failed.");
});

test("the longest possible batch of exceptions fits in a report", async () => {
  captureExports();
  const longest = {
    type: "exception",
    kind: "rejection",
    name: "QuotaExceededError",
    page: "/members/$memberId",
    frames: Array.replicate(`${"a".repeat(80)}.js:1234567:1234567`, 3),
  };

  const { status } = await send(Array.replicate(longest, 16));

  expect(status).toBe(204);
});

test("a failed rate limiter refuses the report and is logged with its code", async () => {
  const exported = captureExports();
  const offline = new Error("private-canary", { cause: { code: "ECONNREFUSED" } });

  const { status, pending } = await send([valid], { success: offline });
  expect(status).toBe(503);
  await Promise.all(pending);

  const logs = Array.join(exported, "");
  expect(logs).toContain("Browser telemetry was refused because its rate limiter failed.");
  expect(logs).toContain("RateLimiterUnavailable");
  expect(logs).toContain("ECONNREFUSED");
  expect(logs).not.toContain("private-canary");
});

test("only complete batches of bounded fields reach exporters", async () => {
  for (const batch of [
    [],
    Array.replicate(valid, 17),
    [valid, { ...valid, message: "private-canary" }],
    [{ ...valid, name: "private-canary" }],
    [{ ...valid, page: "/maps/private-canary" }],
    [{ ...valid, frames: ["/invite/private-canary.js:1:1"] }],
    [{ ...valid, frames: Array.replicate(frame, 4) }],
    [{ type: "media", initiator: "img", durationMs: 2, url: "private-canary" }],
    [{ type: "uploadFailure", kind: "radar", reason: "private-canary" }],
    [{ type: "sync", phase: "private-canary", durationMs: 2 }],
    [{ type: "CLS", page: "/", value: -1 }],
    [{ type: "INP", page: "/", value: 3_600_001 }],
  ]) {
    expect(await send(batch)).toEqual({ status: 400, pending: [] });
  }
});

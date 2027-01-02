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

const send = async (
  events: unknown,
  {
    from = origin,
    success = true,
    contentType = "application/json",
  }: {
    readonly from?: string;
    readonly success?: boolean | Error;
    readonly contentType?: string;
  } = {},
) => {
  const body = JSON.stringify(events);
  const request = new globalThis.Request(`${origin}/api/telemetry/browser`, {
    method: "POST",
    headers: {
      origin: from,
      "content-type": contentType,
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
};

afterEach(() => {
  vi.unstubAllGlobals();
});

test("cross-origin and rate-limited reports are refused without exporting anything", async () => {
  expect(await send([valid], { from: "https://other.test" })).toEqual({ status: 403, pending: [] });
  expect(await send([valid], { success: false })).toEqual({ status: 429, pending: [] });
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

const exportsOf = async (sending: ReturnType<typeof send>) => {
  const exported = captureExports();
  const { status, pending } = await sending;
  await Promise.all(pending);

  return { status, exported: Array.join(exported, "") };
};

test("rate-limited reports are counted with the next report that gets through", async () => {
  await send([valid], { success: false });

  const next = await exportsOf(send([valid]));
  expect(next.exported).toContain("browser.reports.refused");
  expect(next.exported).toContain("RateLimited");

  const later = await exportsOf(send([valid]));
  expect(later.exported).not.toContain("browser.reports.refused");
});

test("a refused report is counted by its reason", async () => {
  const oversized = await exportsOf(send(["x".repeat(8192)]));
  expect(oversized.status).toBe(413);
  expect(oversized.exported).toContain("browser.reports.refused");
  expect(oversized.exported).toContain("ReportTooLarge");

  const plainText = await exportsOf(send([valid], { contentType: "text/plain" }));
  expect(plainText.status).toBe(415);
  expect(plainText.exported).toContain("ContentTypeNotAllowed");
});

test("a wait for sync is exported with whether the Member saw it connect", async () => {
  const wait = { phase: "initial", durationMillis: 7000 };

  const connected = await exportsOf(send([{ type: "sync", ...wait }]));
  expect(connected.exported).toContain("success");

  const abandoned = await exportsOf(send([{ type: "syncAbandoned", ...wait }]));
  expect(abandoned.exported).toContain("browser.zero.connect.duration");
  expect(abandoned.exported).toContain("interrupted");
});

test("a failed save is exported with its reason and where it failed", async () => {
  const { exported } = await exportsOf(
    send([{ type: "mutation", reason: "ConfirmationFailed", phase: "client" }]),
  );

  expect(exported).toContain("browser.mutation.failures");
  expect(exported).toContain("ConfirmationFailed");
  expect(exported).toContain("mutation.phase");
});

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

test("a batch that is incomplete or holds unbounded fields is refused without exporting its content", async () => {
  for (const batch of [
    [],
    Array.replicate(valid, 17),
    [valid, { ...valid, message: "private-canary" }],
    [{ ...valid, name: "private-canary" }],
    [{ ...valid, page: "/maps/private-canary" }],
    [{ ...valid, frames: ["/invite/private-canary.js:1:1"] }],
    [{ ...valid, frames: Array.replicate(frame, 4) }],
    [{ type: "media", initiator: "img", durationMillis: 2, url: "private-canary" }],
    [{ type: "uploadFailure", kind: "radar", reason: "private-canary" }],
    [{ type: "sync", phase: "private-canary", durationMillis: 2 }],
    [{ type: "mutation", reason: "private-canary", phase: "client" }],
    [{ type: "CLS", page: "/", value: -1 }],
    [{ type: "INP", page: "/", value: 3_600_001 }],
  ]) {
    const { status, exported } = await exportsOf(send(batch));
    expect(status).toBe(400);
    expect(exported).toContain("ReportInvalid");
    expect(exported).not.toContain("private-canary");
    expect(exported).not.toContain("Browser exception");
  }
});

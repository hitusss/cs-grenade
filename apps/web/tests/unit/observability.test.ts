import { assert, it } from "@effect/vitest";
import { Array, Effect } from "effect";
import { TestClock } from "effect/testing";
import { expect, test, vi } from "vite-plus/test";

import { BrowserEvent } from "@cs-grenade/contracts/observability";

import { makeBrowserBatcher } from "@/features/observability/batching";
import { collectBrowserTelemetry } from "@/features/observability/collect";

it.effect(
  "batches from the first event, drops overflow, and resets the deadline after a page flush",
  () =>
    Effect.gen(function* () {
      const sent: unknown[] = [];
      const batch = yield* makeBrowserBatcher((events) =>
        Effect.sync(() => {
          sent.push(events);
        }),
      );

      const first = BrowserEvent.cases.CLS.make({ value: 1 });
      const next = BrowserEvent.cases.INP.make({ value: 2 });

      batch.record(first);
      yield* TestClock.adjust("9 seconds");
      for (let i = 0; i < 20; i++) {
        batch.record(next);
      }
      assert.deepStrictEqual(sent, []);
      yield* TestClock.adjust("1 second");
      assert.deepStrictEqual(sent, [[first, ...Array.replicate(next, 15)]]);
      batch.record(first);
      yield* TestClock.adjust("5 seconds");
      batch.flush();
      batch.flush();
      assert.deepStrictEqual(sent.slice(1), [[first]]);

      batch.record(next);
      yield* TestClock.adjust("9 seconds");
      assert.lengthOf(sent, 2);
      yield* TestClock.adjust("1 second");
      assert.deepStrictEqual(sent.slice(2), [[next]]);
    }),
);

it.effect("closing the scope cancels pending delivery and stops accepting events", () =>
  Effect.gen(function* () {
    const send = vi.fn(() => Effect.void);
    const batch = yield* Effect.scoped(
      Effect.gen(function* () {
        const session = yield* makeBrowserBatcher(send);
        session.record(BrowserEvent.cases.CLS.make({ value: 1 }));

        return session;
      }),
    );
    batch.record(BrowserEvent.cases.CLS.make({ value: 2 }));
    batch.flush();
    yield* TestClock.adjust("10 seconds");
    assert.isEmpty(send.mock.calls);
  }),
);

const origin = "https://web.test";
const dataset = { name: "test", url: "https://edge.test" };
const config = { stage: "test", traceRatio: 1, logs: dataset, traces: dataset, metrics: dataset };
const valid = { type: "exception", kind: "error" };

async function collect(
  events: unknown,
  {
    from = origin,
    success = true,
  }: { readonly from?: string; readonly success?: boolean | Error } = {},
) {
  const body = JSON.stringify(events);
  const request = new Request(`${origin}/api/telemetry/browser`, {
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
    [{ type: "connection", state: "private-canary" }],
    [{ type: "media", initiator: "img", delivery: "cache", durationMs: 2, url: "private-canary" }],
    [{ type: "sync", phase: "private-canary", durationMs: 2 }],
    [{ type: "CLS", value: -1 }],
    [{ type: "INP", value: 3_600_001 }],
  ]) {
    expect(await collect(batch)).toBe(400);
  }
});

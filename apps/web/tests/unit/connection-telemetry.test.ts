import { Array } from "effect";
import { expect, test, vi } from "vite-plus/test";

import { connectionReporter } from "@/features/sync/connection-telemetry";

test("Zero times the full connection attempt across retries and deduplicates states", () => {
  const record = vi.fn();
  const report = connectionReporter(record);
  report("initializing", 10);
  report("connecting", 15);
  report("connected", 30);
  report("connected", 35);
  report("disconnected", 100);
  report("connecting", 105);
  report("needs-auth", 120);
  report("connecting", 125);
  report("connected", 150);
  expect(record.mock.calls.flat()).toEqual([
    { type: "connection", state: "initializing" },
    { type: "connection", state: "connecting" },
    { type: "connection", state: "connected" },
    { type: "sync", phase: "initial", durationMs: 20 },
    { type: "connection", state: "disconnected" },
    { type: "connection", state: "connecting" },
    { type: "connection", state: "needs-auth" },
    { type: "connection", state: "connecting" },
    { type: "connection", state: "connected" },
    { type: "sync", phase: "reconnect", durationMs: 50 },
  ]);
});

test("an already connected client and an out-of-range outage do not report misleading timings", () => {
  const record = vi.fn();
  const report = connectionReporter(record);
  report("connected", 0);
  report("disconnected", 1);
  report("connected", 3_600_002);
  report("connecting", 3_600_003);
  report("closed", 3_600_005);
  expect(Array.map(record.mock.calls, ([event]) => event.type)).toEqual(
    Array.replicate("connection", 5),
  );
});

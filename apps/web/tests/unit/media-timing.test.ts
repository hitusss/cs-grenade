import { Schema } from "effect";
import { expect, test } from "vite-plus/test";

import { BrowserBatch } from "@cs-grenade/contracts/observability";

import { mediaTiming } from "@/features/observability/media";

const origin = "https://web.test";
const resource = {
  name: `${origin}/api/media/private-canary`,
  initiatorType: "img",
  duration: 42,
  transferSize: 0,
  decodedBodySize: 100,
  responseStatus: 200,
};

test("media timings distinguish cache reuse, transfers and errors without reporting identifiers", () => {
  for (const [changes, delivery] of [
    [{}, "cache"],
    [{ transferSize: 450, responseStatus: 206 }, "network"],
    [{ transferSize: 100, responseStatus: 403 }, "error"],
    [{ decodedBodySize: 0, responseStatus: 0 }, "unknown"],
  ] as const) {
    const event = mediaTiming({ ...resource, ...changes }, origin);
    expect(event).toEqual({ type: "media", initiator: "img", delivery, durationMs: 42 });
    const batch = [event, { type: "sync", phase: "initial", durationMs: 108 }];
    expect(Schema.decodeSync(BrowserBatch)(JSON.stringify(batch))).toEqual(batch);
  }
  expect(mediaTiming(resource, "https://other.test")).toBeUndefined();
  expect(mediaTiming({ ...resource, name: `${origin}/api/auth` }, origin)).toBeUndefined();
  expect(mediaTiming({ ...resource, duration: 3_600_001 }, origin)).toBeUndefined();
});

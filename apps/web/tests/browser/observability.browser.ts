import * as Effect from "effect/Effect";
import { expect, test, vi } from "vite-plus/test";

import { convertToWebp } from "../../src/features/media/convert-to-webp";
import {
  recordBrowserEvent,
  startBrowserTelemetry,
} from "../../src/features/observability/browser";

test("page exit flushes a bounded anonymous batch without conversion inputs or error details", async () => {
  const send = vi.spyOn(window, "fetch").mockResolvedValue(new Response(null, { status: 204 }));
  try {
    startBrowserTelemetry();
    startBrowserTelemetry();
    recordBrowserEvent({ type: "exception", kind: "react" });
    const image = new File(["private-canary"], "private-canary.jpg");
    await Effect.runPromiseExit(convertToWebp(image, "radar"));
    for (let i = 0; i < 20; i++) recordBrowserEvent({ type: "connection", state: "connected" });
    window.dispatchEvent(new PageTransitionEvent("pagehide"));
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith(
      "/api/telemetry/browser",
      expect.objectContaining({ credentials: "omit", referrerPolicy: "origin", keepalive: true }),
    );
    const body = send.mock.calls[0]?.[1]?.body;
    if (typeof body !== "string") throw new Error("Expected a JSON batch");
    expect(body).not.toContain("private-canary");
    expect(body).toContain('"outcome":"failure"');
    expect(body.match(/"type":/g)).toHaveLength(16);
  } finally {
    send.mockRestore();
  }
});

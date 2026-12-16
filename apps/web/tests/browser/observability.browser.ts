import { Effect } from "effect";
import { expect, test, vi } from "vite-plus/test";

import { convertToWebp } from "@/features/media/convert-to-webp";
import {
  recordBrowserEvent,
  sendBrowserBatch,
  startBrowserTelemetry,
} from "@/features/observability/browser";

test("browser telemetry classifies HTTP and network failures without retrying", async () => {
  const send = vi
    .spyOn(window, "fetch")
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockRejectedValueOnce(new TypeError("offline"));
  try {
    for (const message of ["HTTP 503", "offline"]) {
      const failure = await Effect.runPromise(
        Effect.flip(sendBrowserBatch([{ type: "exception", kind: "react" }])),
      );
      expect(failure._tag).toBe("BrowserDeliveryFailed");
      expect(failure.cause).toMatchObject({ message });
    }
    expect(send).toHaveBeenCalledTimes(2);
  } finally {
    send.mockRestore();
  }
});

test("page exit flushes a bounded anonymous batch without conversion inputs or error details", async () => {
  const send = vi.spyOn(window, "fetch").mockResolvedValue(new Response(null, { status: 204 }));
  try {
    startBrowserTelemetry();
    startBrowserTelemetry();
    recordBrowserEvent({ type: "exception", kind: "react" });
    const image = new File(["private-canary"], "private-canary.jpg");
    await Effect.runPromiseExit(convertToWebp(image, "radar"));
    for (let i = 0; i < 20; i++) recordBrowserEvent({ type: "connection", state: "connected" });
    window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true }));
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
    window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
    recordBrowserEvent({ type: "exception", kind: "react" });
    window.dispatchEvent(new PageTransitionEvent("pagehide"));
    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.calls[1]?.[1]?.body).toContain('"kind":"react"');
  } finally {
    send.mockRestore();
  }
});

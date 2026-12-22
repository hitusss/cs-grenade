import { assert, it } from "@effect/vitest";
import { Effect } from "effect";
import { vi } from "vite-plus/test";

import { BrowserEvent } from "@cs-grenade/contracts/observability";

import { convertToWebp } from "@/features/media/convert-to-webp";
import {
  recordBrowserEvent,
  sendBrowserBatch,
  startBrowserTelemetry,
} from "@/features/observability/browser";

it.effect("browser telemetry classifies HTTP and network failures without retrying", () =>
  Effect.gen(function* () {
    const offline = new TypeError("offline");
    const send = vi
      .spyOn(window, "fetch")
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockRejectedValueOnce(offline);

    try {
      const events = [BrowserEvent.cases.exception.make({ kind: "react" })];
      const http = yield* Effect.flip(sendBrowserBatch(events));
      assert.include(http, { _tag: "BrowserDeliveryRejected", status: 503 });

      const network = yield* Effect.flip(sendBrowserBatch(events));
      assert.strictEqual(network._tag, "BrowserDeliveryFailed");
      assert.strictEqual(network.cause, offline);
      assert.lengthOf(send.mock.calls, 2);
    } finally {
      send.mockRestore();
    }
  }),
);

it.effect(
  "page exit flushes a bounded anonymous batch without conversion inputs or error details",
  () =>
    Effect.gen(function* () {
      const send = vi.spyOn(window, "fetch").mockResolvedValue(new Response(null, { status: 204 }));

      try {
        startBrowserTelemetry();
        startBrowserTelemetry();
        recordBrowserEvent(BrowserEvent.cases.exception.make({ kind: "react" }));
        const image = new File(["private-canary"], "private-canary.jpg");
        yield* Effect.flip(convertToWebp(image, "radar"));

        for (let i = 0; i < 20; i++) {
          recordBrowserEvent(BrowserEvent.cases.connection.make({ state: "connected" }));
        }
        window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true }));
        assert.lengthOf(send.mock.calls, 1);
        const [url, options] = send.mock.calls[0]!;
        assert.strictEqual(url, "/api/telemetry/browser");
        assert.include(options, { credentials: "omit", referrerPolicy: "origin", keepalive: true });

        const body = options?.body;
        if (typeof body !== "string") {
          return assert.fail("Expected a JSON batch");
        }

        assert.notInclude(body, "private-canary");
        assert.include(body, '"outcome":"failure"');
        assert.lengthOf(body.match(/"type":/g) ?? [], 16);

        window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
        recordBrowserEvent(BrowserEvent.cases.exception.make({ kind: "react" }));
        window.dispatchEvent(new PageTransitionEvent("pagehide"));
        assert.lengthOf(send.mock.calls, 2);
        assert.include(send.mock.calls[1]?.[1]?.body, '"kind":"react"');
      } finally {
        send.mockRestore();
      }
    }),
);

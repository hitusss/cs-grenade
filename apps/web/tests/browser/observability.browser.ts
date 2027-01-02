import type { PageTimeline } from "@/features/observability/page-timeline";

import { assert, it } from "@effect/vitest";
import { Effect } from "effect";
import { vi } from "vite-plus/test";

import { BrowserEvent } from "@cs-grenade/contracts/observability";

import { convertToWebp } from "@/features/media/convert-to-webp";
import {
  recordBrowserEvent,
  recordBrowserException,
  startBrowserTelemetry,
} from "@/features/observability/browser";

it.effect(
  "page exit flushes a bounded anonymous batch without conversion inputs or error details",
  () =>
    Effect.gen(function* () {
      const send = vi.spyOn(window, "fetch").mockResolvedValue(new Response(null, { status: 204 }));

      try {
        const pages: PageTimeline = { current: () => "/maps/$mapId", at: () => "/maps" };
        startBrowserTelemetry(pages);
        startBrowserTelemetry(pages);
        recordBrowserException("react", new TypeError("private-canary"));
        const image = new File(["private-canary"], "private-canary.jpg");
        yield* Effect.flip(convertToWebp(image, "radar"));

        for (let i = 0; i < 20; i++) {
          recordBrowserEvent(
            BrowserEvent.cases.mutation.make({ reason: "WorkflowCrashed", phase: "client" }),
          );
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
        assert.include(body, '"name":"TypeError","page":"/maps/$mapId"');
        assert.include(body, '"format":"webp","reason":"UnsupportedImage"');
        assert.lengthOf(body.match(/"type":/g) ?? [], 16);

        window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
        recordBrowserException("react", new TypeError("private-canary"));
        window.dispatchEvent(new PageTransitionEvent("pagehide"));
        assert.lengthOf(send.mock.calls, 2);
        assert.include(send.mock.calls[1]?.[1]?.body, '"kind":"react"');
      } finally {
        send.mockRestore();
      }
    }),
);

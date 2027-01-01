import { assert, it } from "@effect/vitest";
import { Effect } from "effect";

import { uploadMedia } from "@/features/media/upload-media";
import { startBrowserTelemetry } from "@/features/observability/browser";
import { upload, uploadLayer } from "./upload.ts";

const reportedAfter = Effect.fnUntraced(function* (respond: () => Promise<Response>) {
  startBrowserTelemetry({ current: () => "/maps", at: () => "/maps" });
  upload.mockImplementationOnce(respond);
  upload.mockResolvedValue(new Response(null, { status: 204 }));

  yield* uploadMedia("radar", new Uint8Array([1])).pipe(Effect.provide(uploadLayer), Effect.flip);
  window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true }));

  return JSON.parse(globalThis.String(upload.mock.lastCall?.[1]?.body));
});

it.effect("an upload whose connection is lost is reported, although the Server never saw it", () =>
  Effect.gen(function* () {
    const events = yield* reportedAfter(() => Promise.reject(new TypeError("private-canary")));

    assert.deepEqual(events, [{ type: "uploadFailure", kind: "radar", reason: "TransportError" }]);
  }),
);

it.effect("a refused upload is reported with the reason for the refusal", () =>
  Effect.gen(function* () {
    const refusal = {
      _tag: "UnsupportedMediaType",
      reason: { _tag: "UnrecognizedMediaType", kind: "radar" },
    };
    const events = yield* reportedAfter(async () => Response.json(refusal, { status: 415 }));

    assert.deepEqual(events, [
      { type: "uploadFailure", kind: "radar", reason: "UnrecognizedMediaType" },
    ]);
  }),
);

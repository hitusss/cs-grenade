import { assert, it } from "@effect/vitest";
import { Effect } from "effect";

import { uploadMedia } from "@/features/media/upload-media";
import { reportedEvents, startReporting } from "./reported-events";
import { upload, uploadLayer } from "./upload";

const reportedAfter = Effect.fnUntraced(function* (respond: () => Promise<Response>) {
  startReporting();
  upload.mockImplementationOnce(respond);

  yield* uploadMedia("radar", new Uint8Array([1])).pipe(Effect.provide(uploadLayer), Effect.flip);

  return reportedEvents();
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

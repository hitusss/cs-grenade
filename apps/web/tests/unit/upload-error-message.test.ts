import { assert, it } from "@effect/vitest";
import { Effect, Schema } from "effect";

import { UnsupportedMediaReason, UnsupportedMediaType } from "@cs-grenade/contracts/media";
import { uploadErrorMessage } from "@cs-grenade/contracts/media-messages";

it("names the refused file and why its format was refused", () => {
  const unrecognized = new UnsupportedMediaType({
    reason: UnsupportedMediaReason.cases.UnrecognizedMediaType.make({ kind: "radar" }),
  });
  const notAllowed = new UnsupportedMediaType({
    reason: UnsupportedMediaReason.cases.MediaTypeNotAllowed.make({
      kind: "grenadeLineupVideo",
      contentType: "image/webp",
    }),
  });

  assert.strictEqual(
    uploadErrorMessage(unrecognized),
    "Could not upload the Radar because its file isn't WebP. Select the file again.",
  );
  assert.strictEqual(
    uploadErrorMessage(notAllowed),
    "Could not upload the Grenade Lineup video because its file is WebP instead of MP4. Select a different file.",
  );
});

it.effect("explains a refusal from a server that sends no reason", () =>
  Effect.gen(function* () {
    const error = yield* Schema.decodeUnknownEffect(UnsupportedMediaType)({
      _tag: "UnsupportedMediaType",
    });

    assert.strictEqual(
      uploadErrorMessage(error),
      "Could not upload a file because its format isn't supported. Select the file again.",
    );
  }),
);

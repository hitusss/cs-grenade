import type { MediaKind } from "@cs-grenade/contracts/media";

import { Effect } from "effect";

import { BrowserEvent } from "@cs-grenade/contracts/observability";

import { recordBrowserEvent } from "@/features/observability/browser";
import { ApiClient } from "@/lib/api";
import { MediaChoice } from "./media-choice";

export const uploadMedia = Effect.fn("Media.upload")(function* (
  kind: MediaKind,
  bytes: Uint8Array,
) {
  const api = yield* ApiClient;
  const { id } = yield* api.media.upload({ query: { kind }, payload: bytes }).pipe(
    Effect.tapError((failure) =>
      Effect.sync(() =>
        recordBrowserEvent(
          BrowserEvent.cases.uploadFailure.make({
            kind,
            reason: "reason" in failure ? failure.reason._tag : failure._tag,
          }),
        ),
      ),
    ),
  );

  return id;
});

export const mediaIdOf = (choice: MediaChoice, kind: MediaKind) =>
  MediaChoice.match(choice, {
    Stored: ({ mediaId }) => Effect.succeed(mediaId),
    Picked: ({ bytes }) => uploadMedia(kind, bytes),
  });

export type UploadError = Effect.Error<ReturnType<typeof uploadMedia>>;

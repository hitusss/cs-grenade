import type { MediaKind } from "@cs-grenade/contracts/media";

import { Effect } from "effect";

import { ApiClient } from "@/lib/api";
import { MediaChoice } from "./media-choice";

export const uploadMedia = Effect.fn("Media.upload")(function* (
  kind: MediaKind,
  bytes: Uint8Array,
) {
  const api = yield* ApiClient;
  const { id } = yield* api.media.upload({ query: { kind }, payload: bytes });

  return id;
});

export const mediaIdOf = (choice: MediaChoice, kind: MediaKind) =>
  MediaChoice.match(choice, {
    Stored: ({ mediaId }) => Effect.succeed(mediaId),
    Picked: ({ bytes }) => uploadMedia(kind, bytes),
  });

export type UploadError = Effect.Error<ReturnType<typeof uploadMedia>>;

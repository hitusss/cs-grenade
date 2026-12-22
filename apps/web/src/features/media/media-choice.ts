import { Schema } from "effect";
import { SecureRandom } from "effect/crypto";

import { MediaId } from "@cs-grenade/contracts/media";

export const MediaChoice = Schema.TaggedUnion({
  Stored: { mediaId: MediaId },
  Picked: { key: Schema.String, bytes: Schema.Uint8Array },
});
export type MediaChoice = typeof MediaChoice.Type;

export const picked = (bytes: Uint8Array): MediaChoice =>
  MediaChoice.cases.Picked.make({ key: SecureRandom.uuidV4Unsafe(), bytes });

export const keyOf = (choice: MediaChoice): string =>
  MediaChoice.match(choice, {
    Stored: ({ mediaId }) => mediaId,
    Picked: ({ key }) => key,
  });

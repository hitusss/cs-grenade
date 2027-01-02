import { Schema } from "effect";
import { SecureRandom } from "effect/crypto";

import { MediaId } from "@cs-grenade/contracts/media";

const BlobBytes = Schema.declare(
  (value): value is Uint8Array<ArrayBuffer> =>
    value instanceof Uint8Array && value.buffer instanceof ArrayBuffer,
);

export const MediaChoice = Schema.TaggedUnion({
  Stored: { mediaId: MediaId },
  Picked: { key: Schema.String, bytes: BlobBytes },
});
export type MediaChoice = typeof MediaChoice.Type;

export const picked = (bytes: Uint8Array<ArrayBuffer>): MediaChoice =>
  MediaChoice.cases.Picked.make({ key: SecureRandom.uuidV4Unsafe(), bytes });

export const keyOf = (choice: MediaChoice): string =>
  MediaChoice.match(choice, {
    Stored: ({ mediaId }) => mediaId,
    Picked: ({ key }) => key,
  });

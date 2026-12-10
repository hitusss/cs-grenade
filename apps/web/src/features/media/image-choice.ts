import type { MediaKind } from "@cs-grenade/contracts/media";

import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { MediaId } from "@cs-grenade/contracts/media";

import { uploadMedia } from "./upload-media";

/** An image already uploaded, kept as it is. */
const StoredImage = Schema.TaggedStruct("Stored", { mediaId: MediaId });

/**
 * An image picked in a form and converted to WebP, uploaded on save. Its preview URL
 * isn't kept here: the preview creates and revokes it, so closing the form can't leak it.
 */
const PickedImage = Schema.TaggedStruct("Picked", { bytes: Schema.Uint8Array });

/** The image a form field holds: one already uploaded, or one picked to upload on save. */
export const ImageChoice = Schema.Union([StoredImage, PickedImage]);
export type ImageChoice = typeof ImageChoice.Type;

/** The Media id of `image`, uploading it first as `kind` if it was just picked. */
export const mediaIdOf = (image: ImageChoice, kind: MediaKind) =>
  image._tag === "Stored" ? Effect.succeed(image.mediaId) : uploadMedia(kind, image.bytes);

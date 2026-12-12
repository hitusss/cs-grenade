import type { EncodeOptions } from "@jsquash/webp/meta";

import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { imageTypeOf, mediaKindRules, type MediaKind } from "@cs-grenade/contracts/media";

import { formatBytes } from "./format-bytes";

export class UnsupportedImage extends Schema.TaggedError<
  UnsupportedImage,
  { readonly brand: unique symbol }
>()("UnsupportedImage", {}) {}

export class ImageTooLarge extends Schema.TaggedError<
  ImageTooLarge,
  { readonly brand: unique symbol }
>()("ImageTooLarge", { maxBytes: Schema.Finite }) {}

export class ImageConversionFailed extends Schema.TaggedError<
  ImageConversionFailed,
  { readonly brand: unique symbol }
>()("ImageConversionFailed", { cause: Schema.Defect() }) {}

/** The kinds of media that are images. */
export type ImageKind = Exclude<MediaKind, "grenadeLineupVideo">;

/**
 * Logos are small and shown small, so they are shrunk and compressed. Radars stay
 * lossless, since Grenade Lineups are placed on them pixel by pixel. Grenade Lineup
 * images keep their size, since players aim by their details.
 */
const encodings: Record<
  ImageKind,
  { readonly maxSide: number | undefined; readonly options: Partial<EncodeOptions> }
> = {
  mapLogo: { maxSide: 512, options: { quality: 80 } },
  radar: { maxSide: undefined, options: { lossless: 1 } },
  grenadeLineupImage: { maxSide: undefined, options: { quality: 80 } },
};

/** Accepted image formats, for a file input's `accept`. */
export const acceptedImages = "image/png,image/jpeg,image/webp";

const tryConversion = <A>(run: () => Promise<A>) =>
  Effect.tryPromise({ try: run, catch: (cause) => new ImageConversionFailed({ cause }) });

const pixelsOf = Effect.fnUntraced(function* (file: Blob, maxSide: number | undefined) {
  const bitmap = yield* tryConversion(() => createImageBitmap(file));
  try {
    const scale =
      maxSide === undefined ? 1 : Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = new OffscreenCanvas(width, height);
    const context = canvas.getContext("2d");
    if (context === null) {
      return yield* new ImageConversionFailed({ cause: new Error("No 2D canvas available") });
    }
    context.imageSmoothingQuality = "high";
    context.drawImage(bitmap, 0, 0, width, height);
    return context.getImageData(0, 0, width, height);
  } finally {
    bitmap.close();
  }
});

/**
 * Re-encodes a JPEG, PNG or WebP as WebP, even when it already is one, so every
 * stored image is encoded the same way and carries no metadata from the original.
 */
export const convertToWebp = Effect.fn("convertToWebp")(function* (file: Blob, kind: ImageKind) {
  const head = new Uint8Array(yield* tryConversion(() => file.slice(0, 16).arrayBuffer()));
  if (Option.isNone(imageTypeOf(head))) return yield* new UnsupportedImage();
  const encoding = encodings[kind];
  const pixels = yield* pixelsOf(file, encoding.maxSide);
  const { default: encode } = yield* tryConversion(() => import("@jsquash/webp/encode"));
  const webp = new Uint8Array(yield* tryConversion(() => encode(pixels, encoding.options)));
  if (webp.byteLength > mediaKindRules[kind].maxBytes) {
    return yield* new ImageTooLarge({ maxBytes: mediaKindRules[kind].maxBytes });
  }
  return webp;
});

export const conversionErrorMessage = (
  error: UnsupportedImage | ImageTooLarge | ImageConversionFailed,
): string => {
  switch (error._tag) {
    case "UnsupportedImage":
      return "Choose a JPEG, PNG or WebP image.";
    case "ImageTooLarge":
      return `This image is larger than ${formatBytes(error.maxBytes)} after conversion to WebP.`;
    case "ImageConversionFailed":
      return "Could not read this image. Try another file.";
  }
};

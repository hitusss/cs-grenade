import type { EncodeOptions } from "@jsquash/webp/meta";

import { Effect, Match, Option, Schema } from "effect";

import { imageTypeOf, mediaKindRules } from "@cs-grenade/contracts/media";
import { formatBytes } from "@cs-grenade/utils";

import { observeConversion } from "./conversion-telemetry";
import { ImageKind, imageFormatsOf } from "./image-formats";

export class UnsupportedImage extends Schema.TaggedError<
  UnsupportedImage,
  { readonly brand: unique symbol }
>()("UnsupportedImage", { kind: ImageKind }) {}

export class ImageTooLarge extends Schema.TaggedError<
  ImageTooLarge,
  { readonly brand: unique symbol }
>()("ImageTooLarge", { maxBytes: Schema.Finite }) {}

export class ImageConversionFailed extends Schema.TaggedError<
  ImageConversionFailed,
  { readonly brand: unique symbol }
>()("ImageConversionFailed", { cause: Schema.Defect() }) {}

export class CanvasUnavailable extends Schema.TaggedError<
  CanvasUnavailable,
  { readonly brand: unique symbol }
>()("CanvasUnavailable", {}) {}

const encodings: globalThis.Record<
  ImageKind,
  { readonly maxSide: Option.Option<number>; readonly options: Partial<EncodeOptions> }
> = {
  mapLogo: { maxSide: Option.some(512), options: { quality: 80 } },
  radar: { maxSide: Option.none(), options: { lossless: 1 } },
  grenadeLineupImage: { maxSide: Option.none(), options: { quality: 80 } },
};

export class ImageReadFailed extends Schema.TaggedError<
  ImageReadFailed,
  { readonly brand: unique symbol }
>()("ImageReadFailed", { cause: Schema.Defect() }) {}

class ImageDecodeFailed extends Schema.TaggedError<
  ImageDecodeFailed,
  { readonly brand: unique symbol }
>()("ImageDecodeFailed", { cause: Schema.Defect() }) {}

class WebpEncoderUnavailable extends Schema.TaggedError<
  WebpEncoderUnavailable,
  { readonly brand: unique symbol }
>()("WebpEncoderUnavailable", { cause: Schema.Defect() }) {}

const drawPixels = Effect.fnUntraced(function* (
  bitmap: ImageBitmap,
  maxSide: Option.Option<number>,
) {
  const scale = Option.match(maxSide, {
    onNone: () => 1,
    onSome: (limit) => Math.min(1, limit / Math.max(bitmap.width, bitmap.height)),
  });
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext("2d");
  if (context === null) {
    return yield* new CanvasUnavailable();
  }

  context.imageSmoothingQuality = "high";
  context.drawImage(bitmap, 0, 0, width, height);

  return context.getImageData(0, 0, width, height);
});

const pixelsOf = (file: Blob, maxSide: Option.Option<number>) =>
  Effect.acquireUseRelease(
    Effect.tryPromise({
      try: () => createImageBitmap(file),
      catch: (cause) => new ImageDecodeFailed({ cause }),
    }),
    (bitmap) => drawPixels(bitmap, maxSide),
    (bitmap) => Effect.sync(() => bitmap.close()),
  );

export const convertToWebp = Effect.fn("Media.convertToWebp")(function* (
  file: Blob,
  kind: ImageKind,
) {
  const header = yield* Effect.tryPromise({
    try: () => file.slice(0, 16).arrayBuffer(),
    catch: (cause) => new ImageReadFailed({ cause }),
  });
  if (Option.isNone(imageTypeOf(new Uint8Array(header)))) {
    return yield* new UnsupportedImage({ kind });
  }

  const encoding = encodings[kind];
  const pixels = yield* pixelsOf(file, encoding.maxSide);
  const { default: encode } = yield* Effect.tryPromise({
    try: () => import("@jsquash/webp/encode"),
    catch: (cause) => new WebpEncoderUnavailable({ cause }),
  });
  const encoded = yield* Effect.tryPromise({
    try: () => encode(pixels, encoding.options),
    catch: (cause) => new ImageConversionFailed({ cause }),
  });

  const webp = new Uint8Array(encoded);
  if (webp.byteLength > mediaKindRules[kind].maxBytes) {
    return yield* new ImageTooLarge({ maxBytes: mediaKindRules[kind].maxBytes });
  }

  return webp;
}, observeConversion("webp"));

export const ImageConversionError = Schema.Union([
  UnsupportedImage,
  ImageTooLarge,
  ImageConversionFailed,
  CanvasUnavailable,
  ImageReadFailed,
  ImageDecodeFailed,
  WebpEncoderUnavailable,
]);
export type ImageConversionError = typeof ImageConversionError.Type;

export const imageConversionMessage = (error: ImageConversionError) =>
  Match.valueTags(error, {
    UnsupportedImage: ({ kind }: UnsupportedImage) =>
      `This image format isn't supported. Choose a file in one of these formats: ${imageFormatsOf(kind).label}.`,
    ImageTooLarge: ({ maxBytes }: ImageTooLarge) =>
      `This image is larger than ${formatBytes(maxBytes)} after conversion. Choose a smaller image.`,
    CanvasUnavailable: () => "Image conversion requires a 2D canvas. Try another browser.",
    ImageReadFailed: () => "Could not read the image file. Select the file again.",
    ImageDecodeFailed: () => "The browser could not decode this image. Choose a different image.",
    WebpEncoderUnavailable: () =>
      "Could not load the WebP converter. Check your connection and try again.",
    ImageConversionFailed: () => "Could not convert this image to WebP. Try another file.",
  });

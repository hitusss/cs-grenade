import type { EncodeOptions } from "@jsquash/webp/meta";

import { Effect, Option, Schema } from "effect";

import { mediaKindRules } from "@cs-grenade/contracts/media";
import { imageTypeOf } from "@cs-grenade/contracts/media-type";

import { observeConversion } from "./conversion-telemetry";
import { ImageKind } from "./image-formats";

export const ImageConversionFailure = Schema.TaggedUnion({
  UnsupportedImage: { kind: ImageKind },
  ImageTooLarge: { maxBytes: Schema.Finite },
  ImageConversionFailed: { cause: Schema.Defect() },
  CanvasUnavailable: {},
  ImageReadFailed: { cause: Schema.Defect() },
  ImageDecodeFailed: { cause: Schema.Defect() },
  WebpEncoderUnavailable: { cause: Schema.Defect() },
});

export class ImageConversionError extends Schema.TaggedError<
  ImageConversionError,
  { readonly brand: unique symbol }
>()("ImageConversionError", { reason: ImageConversionFailure }) {}

const encodings: globalThis.Record<
  ImageKind,
  { readonly maxSide: Option.Option<number>; readonly options: Partial<EncodeOptions> }
> = {
  mapLogo: { maxSide: Option.some(512), options: { quality: 80 } },
  radar: { maxSide: Option.none(), options: { lossless: 1 } },
  grenadeLineupImage: { maxSide: Option.none(), options: { quality: 80 } },
};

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
    return yield* new ImageConversionError({
      reason: ImageConversionFailure.cases.CanvasUnavailable.make({}),
    });
  }

  context.imageSmoothingQuality = "high";
  context.drawImage(bitmap, 0, 0, width, height);

  return context.getImageData(0, 0, width, height);
});

const pixelsOf = (file: Blob, maxSide: Option.Option<number>) =>
  Effect.acquireUseRelease(
    Effect.tryPromise({
      try: () => createImageBitmap(file),
      catch: (cause) =>
        new ImageConversionError({
          reason: ImageConversionFailure.cases.ImageDecodeFailed.make({ cause }),
        }),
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
    catch: (cause) =>
      new ImageConversionError({
        reason: ImageConversionFailure.cases.ImageReadFailed.make({ cause }),
      }),
  });
  if (Option.isNone(imageTypeOf(new Uint8Array(header)))) {
    return yield* new ImageConversionError({
      reason: ImageConversionFailure.cases.UnsupportedImage.make({ kind }),
    });
  }

  const encoding = encodings[kind];
  const pixels = yield* pixelsOf(file, encoding.maxSide);
  const { default: encode } = yield* Effect.tryPromise({
    try: () => import("@jsquash/webp/encode"),
    catch: (cause) =>
      new ImageConversionError({
        reason: ImageConversionFailure.cases.WebpEncoderUnavailable.make({ cause }),
      }),
  });
  const encoded = yield* Effect.tryPromise({
    try: () => encode(pixels, encoding.options),
    catch: (cause) =>
      new ImageConversionError({
        reason: ImageConversionFailure.cases.ImageConversionFailed.make({ cause }),
      }),
  });

  const webp = new Uint8Array(encoded);
  if (webp.byteLength > mediaKindRules[kind].maxBytes) {
    return yield* new ImageConversionError({
      reason: ImageConversionFailure.cases.ImageTooLarge.make({
        maxBytes: mediaKindRules[kind].maxBytes,
      }),
    });
  }

  return webp;
}, observeConversion("webp"));

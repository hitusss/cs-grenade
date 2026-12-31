import type { ImageConversionError, ImageTooLarge, UnsupportedImage } from "./convert-to-webp";

import { Match } from "effect";

import { formatBytes } from "@cs-grenade/utils";

import { imageFormatsOf } from "./image-formats";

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

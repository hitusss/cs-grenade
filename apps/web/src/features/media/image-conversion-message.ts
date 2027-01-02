import type { ImageConversionError } from "./convert-to-webp";

import { formatBytes } from "@cs-grenade/utils";

import { ImageConversionFailure } from "./convert-to-webp";
import { imageFormatsOf } from "./image-formats";

export const imageConversionMessage = ({ reason }: ImageConversionError) =>
  ImageConversionFailure.match(reason, {
    UnsupportedImage: ({ kind }) =>
      `This image format isn't supported. Choose a file in one of these formats: ${imageFormatsOf(kind).label}.`,
    ImageTooLarge: ({ maxBytes }) =>
      `This image is larger than ${formatBytes(maxBytes)} after conversion. Choose a smaller image.`,
    CanvasUnavailable: () => "Image conversion requires a 2D canvas. Try another browser.",
    ImageReadFailed: () => "Could not read the image file. Select the file again.",
    ImageDecodeFailed: () => "The browser could not decode this image. Choose a different image.",
    WebpEncoderUnavailable: () =>
      "Could not load the WebP converter. Check your connection and try again.",
    ImageConversionFailed: () => "Could not convert this image to WebP. Try another file.",
  });

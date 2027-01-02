import type { ImageType } from "@cs-grenade/contracts/media-type";

import { Array, Schema } from "effect";

import { mediaKindRules } from "@cs-grenade/contracts/media";
import { imageTypes } from "@cs-grenade/contracts/media-type";

import { locale } from "@/lib/locale";

export const ImageKind = Schema.Literals(["mapLogo", "radar", "grenadeLineupImage"]);
export type ImageKind = typeof ImageKind.Type;

const svgType = "image/svg+xml";

const formatNames: globalThis.Record<typeof svgType | ImageType, string> = {
  [svgType]: "SVG",
  "image/jpeg": "JPEG",
  "image/png": "PNG",
  "image/webp": "WebP",
};

const choiceFormat = new Intl.ListFormat(locale, { type: "disjunction" });

export const acceptsSvg = (kind: ImageKind) => Array.contains(mediaKindRules[kind].types, svgType);

export const imageFormatsOf = (kind: ImageKind) => {
  const types: ReadonlyArray<typeof svgType | ImageType> = acceptsSvg(kind)
    ? [svgType, ...imageTypes]
    : imageTypes;

  return {
    accept: Array.join(types, ","),
    label: choiceFormat.format(Array.map(types, (type) => formatNames[type])),
  };
};

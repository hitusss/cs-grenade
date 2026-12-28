import { Array, Schema } from "effect";

import { mediaKindRules } from "@cs-grenade/contracts/media";

export const ImageKind = Schema.Literals(["mapLogo", "radar", "grenadeLineupImage"]);
export type ImageKind = typeof ImageKind.Type;

export const acceptedImages = "image/png,image/jpeg,image/webp";

export const acceptsSvg = (kind: ImageKind) =>
  Array.contains(mediaKindRules[kind].types, "image/svg+xml");

export const imageFormatsOf = (kind: ImageKind) =>
  acceptsSvg(kind)
    ? { accept: `${acceptedImages},image/svg+xml`, label: "SVG, JPEG, PNG or WebP" }
    : { accept: acceptedImages, label: "JPEG, PNG or WebP" };

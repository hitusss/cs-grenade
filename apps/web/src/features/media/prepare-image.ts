import type { ImageKind } from "./image-formats";

import { Effect, Option, Schema } from "effect";

import { mediaKindRules, SvgProblem } from "@cs-grenade/contracts/media";
import { isSvg, svgHeaderBytes } from "@cs-grenade/contracts/media-type";

import { convertToWebp, ImageConversionError, ImageReadFailed } from "./convert-to-webp";
import { acceptsSvg } from "./image-formats";

class UnusableSvg extends Schema.TaggedError<UnusableSvg, { readonly brand: unique symbol }>()(
  "UnusableSvg",
  { problem: SvgProblem },
) {}

class SvgTooLarge extends Schema.TaggedError<SvgTooLarge, { readonly brand: unique symbol }>()(
  "SvgTooLarge",
  { maxBytes: Schema.Finite },
) {}

class SvgCheckUnavailable extends Schema.TaggedError<
  SvgCheckUnavailable,
  { readonly brand: unique symbol }
>()("SvgCheckUnavailable", { cause: Schema.Defect() }) {}

const bytesOf = (file: Blob) =>
  Effect.tryPromise({
    try: async () => new Uint8Array(await file.arrayBuffer()),
    catch: (cause) => new ImageReadFailed({ cause }),
  });

const checkedSvgOf = Effect.fnUntraced(function* (file: Blob, kind: ImageKind) {
  const { maxBytes } = mediaKindRules[kind];
  if (file.size > maxBytes) {
    return yield* new SvgTooLarge({ maxBytes });
  }

  const bytes = yield* bytesOf(file);
  const { svgProblemOf } = yield* Effect.tryPromise({
    try: () => import("@cs-grenade/contracts/svg-problem"),
    catch: (cause) => new SvgCheckUnavailable({ cause }),
  });
  const problem = svgProblemOf(bytes);
  if (Option.isSome(problem)) {
    return yield* new UnusableSvg({ problem: problem.value });
  }

  return bytes;
});

export const prepareImage = Effect.fnUntraced(function* (file: Blob, kind: ImageKind) {
  if (acceptsSvg(kind)) {
    const header = yield* bytesOf(file.slice(0, svgHeaderBytes));
    if (isSvg(header)) {
      return yield* checkedSvgOf(file, kind);
    }
  }

  return yield* convertToWebp(file, kind);
});

export const PrepareImageError = Schema.Union([
  ...ImageConversionError.members,
  UnusableSvg,
  SvgTooLarge,
  SvgCheckUnavailable,
]);
export type PrepareImageError = typeof PrepareImageError.Type;

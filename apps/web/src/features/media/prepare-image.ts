import type { ImageKind } from "./image-formats";

import { Effect, Option, Schema } from "effect";

import { mediaKindRules, SvgProblem } from "@cs-grenade/contracts/media";
import { isSvg, svgHeaderBytes } from "@cs-grenade/contracts/media-type";

import { convertToWebp, ImageConversionError, ImageConversionFailure } from "./convert-to-webp";
import { acceptsSvg } from "./image-formats";

export const SvgFailure = Schema.TaggedUnion({
  UnusableSvg: { problem: SvgProblem },
  SvgTooLarge: { maxBytes: Schema.Finite },
  SvgCheckUnavailable: { cause: Schema.Defect() },
});

class SvgError extends Schema.TaggedError<SvgError, { readonly brand: unique symbol }>()(
  "SvgError",
  { reason: SvgFailure },
) {}

export const PrepareImageError = Schema.Union([ImageConversionError, SvgError]);
export type PrepareImageError = typeof PrepareImageError.Type;

const bytesOf = (file: Blob) =>
  Effect.tryPromise({
    try: async () => new Uint8Array(await file.arrayBuffer()),
    catch: (cause) =>
      new ImageConversionError({
        reason: ImageConversionFailure.cases.ImageReadFailed.make({ cause }),
      }),
  });

const readSvg = Effect.fnUntraced(function* (file: Blob, kind: ImageKind) {
  const { maxBytes } = mediaKindRules[kind];
  if (file.size > maxBytes) {
    return yield* new SvgError({ reason: SvgFailure.cases.SvgTooLarge.make({ maxBytes }) });
  }

  const bytes = yield* bytesOf(file);
  const { svgProblemOf } = yield* Effect.tryPromise({
    try: () => import("@cs-grenade/contracts/svg-problem"),
    catch: (cause) =>
      new SvgError({ reason: SvgFailure.cases.SvgCheckUnavailable.make({ cause }) }),
  });
  const problem = svgProblemOf(bytes);
  if (Option.isSome(problem)) {
    return yield* new SvgError({
      reason: SvgFailure.cases.UnusableSvg.make({ problem: problem.value }),
    });
  }

  return bytes;
});

export const prepareImage = Effect.fnUntraced(function* (file: Blob, kind: ImageKind) {
  if (acceptsSvg(kind)) {
    const header = yield* bytesOf(file.slice(0, svgHeaderBytes));
    if (isSvg(header)) {
      return yield* readSvg(file, kind);
    }
  }

  return yield* convertToWebp(file, kind);
});

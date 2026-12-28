import type { PrepareImageError } from "./prepare-image";

import { Match } from "effect";

import { svgProblemMessage } from "@cs-grenade/contracts/media-messages";
import { formatBytes } from "@cs-grenade/utils";

import { imageConversionMessage } from "./convert-to-webp";

export const prepareImageMessage = (error: PrepareImageError) =>
  Match.value(error).pipe(
    Match.tag("UnusableSvg", ({ problem }) => svgProblemMessage(problem)),
    Match.tag(
      "SvgTooLarge",
      ({ maxBytes }) =>
        `Could not use this SVG because it is larger than ${formatBytes(maxBytes)}. Simplify it and export it again.`,
    ),
    Match.tag(
      "SvgCheckUnavailable",
      () =>
        "Could not check this SVG because the SVG checker did not load. Check your connection and try again.",
    ),
    Match.orElse(imageConversionMessage),
  );

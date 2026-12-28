import { assert, it } from "@effect/vitest";
import { Effect, Option } from "effect";

import { imageTypeOf, mediaKindRules } from "@cs-grenade/contracts/media";

import { prepareImage } from "@/features/media/prepare-image";
import { prepareImageMessage } from "@/features/media/prepare-image-message";

const svg = (content = "") =>
  new Blob([
    `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="10"><path d="M0 0h9"/>${content}</svg>`,
  ]);

it.effect("a Radar's SVG is kept exactly as chosen", () =>
  Effect.gen(function* () {
    const file = svg();
    const prepared = yield* prepareImage(file, "radar");
    const original = yield* Effect.promise(() => file.arrayBuffer());

    assert.deepStrictEqual(prepared, new Uint8Array(original));
  }),
);

it.effect("a Radar's PNG still becomes WebP", () =>
  Effect.gen(function* () {
    const canvas = new OffscreenCanvas(4, 4);
    canvas.getContext("2d")!.fillRect(0, 0, 4, 4);
    const png = yield* Effect.promise(() => canvas.convertToBlob());
    const prepared = yield* prepareImage(png, "radar");

    assert.deepStrictEqual(imageTypeOf(prepared), Option.some("image/webp"));
  }),
);

it.effect("a Radar's SVG with a script is refused with the reason", () =>
  Effect.gen(function* () {
    const error = yield* Effect.flip(prepareImage(svg("<script/>"), "radar"));

    assert.include(prepareImageMessage(error), "contains scripts");
  }),
);

it.effect("a Radar's SVG over the size limit is refused with the limit", () =>
  Effect.gen(function* () {
    const oversized = svg(" ".repeat(mediaKindRules.radar.maxBytes));
    const error = yield* Effect.flip(prepareImage(oversized, "radar"));

    assert.include(prepareImageMessage(error), "larger than 10 MiB");
  }),
);

it.effect("a Radar in an unknown format is refused with every format it accepts", () =>
  Effect.gen(function* () {
    const error = yield* Effect.flip(prepareImage(new Blob(["GIF89a"]), "radar"));

    assert.include(prepareImageMessage(error), "formats: SVG, JPEG, PNG or WebP.");
  }),
);

it.effect("a Map logo can't be an SVG", () =>
  Effect.gen(function* () {
    const error = yield* Effect.flip(prepareImage(svg(), "mapLogo"));

    assert.include(prepareImageMessage(error), "formats: JPEG, PNG or WebP.");
  }),
);

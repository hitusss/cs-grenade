import { assert, it } from "@effect/vitest";
import { Effect, Option } from "effect";

import { imageTypeOf } from "@cs-grenade/contracts/media-type";

import { prepareImage } from "@/features/media/prepare-image";

const svg = () =>
  new Blob([
    '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="10"><path d="M0 0h9"/></svg>',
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

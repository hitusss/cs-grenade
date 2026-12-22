import { assert, it } from "@effect/vitest";
import { Effect, Option } from "effect";

import { imageTypeOf } from "@cs-grenade/contracts/media";

import { convertToWebp, UnsupportedImage } from "@/features/media/convert-to-webp";

const draw = async ({
  width,
  height,
  type,
}: {
  readonly width: number;
  readonly height: number;
  readonly type: string;
}) => {
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext("2d")!;
  context.fillStyle = "#23314a";
  context.fillRect(0, 0, width / 2, height);
  context.fillStyle = "#f08c00";
  context.fillRect(width / 2, 0, width / 4, height / 2);

  return canvas.convertToBlob({ type, quality: 0.9 });
};

const pixelsOf = async (bytes: Uint8Array<ArrayBuffer>) => {
  const bitmap = await createImageBitmap(new Blob([bytes], { type: "image/webp" }));
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  const context = canvas.getContext("2d")!;
  context.drawImage(bitmap, 0, 0);

  return context.getImageData(0, 0, bitmap.width, bitmap.height);
};

it.effect("Radars become lossless WebP, keeping every pixel and their full size", () =>
  Effect.gen(function* () {
    const png = yield* Effect.promise(() => draw({ width: 300, height: 200, type: "image/png" }));
    const webp = yield* convertToWebp(png, "radar");

    assert.deepStrictEqual(imageTypeOf(webp), Option.some("image/webp"));

    const original = yield* Effect.promise(() => png.arrayBuffer());
    const before = yield* Effect.promise(() => pixelsOf(new Uint8Array(original)));
    const after = yield* Effect.promise(() => pixelsOf(webp));

    assert.deepStrictEqual([after.width, after.height], [300, 200]);
    assert.deepStrictEqual(after.data, before.data);
  }),
);

it.effect("logos become lossy WebP, at most 512 pixels on their longer side", () =>
  Effect.gen(function* () {
    const jpeg = yield* Effect.promise(() =>
      draw({ width: 2000, height: 1000, type: "image/jpeg" }),
    );
    const webp = yield* convertToWebp(jpeg, "mapLogo");

    assert.deepStrictEqual(imageTypeOf(webp), Option.some("image/webp"));

    const after = yield* Effect.promise(() => pixelsOf(webp));

    assert.deepStrictEqual([after.width, after.height], [512, 256]);
  }),
);

it.effect("WebP is converted too, rather than uploaded as picked", () =>
  Effect.gen(function* () {
    const image = yield* Effect.promise(() => draw({ width: 64, height: 64, type: "image/webp" }));
    const buffer = yield* Effect.promise(() => image.arrayBuffer());
    const original = new Uint8Array(buffer);
    const webp = yield* convertToWebp(new Blob([original]), "radar");

    assert.deepStrictEqual(imageTypeOf(webp), Option.some("image/webp"));
    assert.notDeepEqual(webp, original);
  }),
);

it.effect("anything but JPEG, PNG or WebP is refused", () =>
  Effect.gen(function* () {
    const svg = new Blob(["<svg xmlns='http://www.w3.org/2000/svg'/>"], { type: "image/svg+xml" });
    const error = yield* Effect.flip(convertToWebp(svg, "mapLogo"));

    assert.instanceOf(error, UnsupportedImage);
  }),
);

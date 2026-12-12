import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import { expect, test } from "vite-plus/test";

import { imageTypeOf } from "@cs-grenade/contracts/media";

import { convertToWebp, type ImageKind } from "@/features/media/convert-to-webp";

const draw = async (width: number, height: number, type: string) => {
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext("2d")!;
  // Hard edges and a transparent area, the way Radars look.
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

const convert = (file: Blob, kind: ImageKind) => Effect.runPromise(convertToWebp(file, kind));

test("Radars become lossless WebP, keeping every pixel and their full size", async () => {
  const png = await draw(300, 200, "image/png");
  const webp = await convert(png, "radar");
  expect(imageTypeOf(webp)).toEqual(Option.some("image/webp"));
  const before = await pixelsOf(new Uint8Array(await png.arrayBuffer()));
  const after = await pixelsOf(webp);
  expect([after.width, after.height]).toEqual([300, 200]);
  expect(after.data).toEqual(before.data);
});

test("logos become lossy WebP, at most 512 pixels on their longer side", async () => {
  const jpeg = await draw(2000, 1000, "image/jpeg");
  const webp = await convert(jpeg, "mapLogo");
  expect(imageTypeOf(webp)).toEqual(Option.some("image/webp"));
  const after = await pixelsOf(webp);
  expect([after.width, after.height]).toEqual([512, 256]);
});

test("WebP is converted too, rather than uploaded as picked", async () => {
  const original = new Uint8Array(await (await draw(64, 64, "image/webp")).arrayBuffer());
  const webp = await convert(new Blob([original]), "radar");
  expect(imageTypeOf(webp)).toEqual(Option.some("image/webp"));
  expect(webp).not.toEqual(original);
});

test("anything but JPEG, PNG or WebP is refused", async () => {
  const svg = new Blob(["<svg xmlns='http://www.w3.org/2000/svg'/>"], { type: "image/svg+xml" });
  const error = await Effect.runPromise(Effect.flip(convertToWebp(svg, "mapLogo")));
  expect(error._tag).toBe("UnsupportedImage");
});

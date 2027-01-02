import type { MediaChoice } from "@/features/media/media-choice";

import { Array } from "effect";
import { useState } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { ImagesPicker } from "@/features/media/images-picker";
import { holdDecoding } from "./hold-decoding";
import { pngFile } from "./png-file";
import { createTestRoot } from "./test-root";

import "@/styles.css";

const root = createTestRoot();

let decoding = holdDecoding();

beforeEach(() => {
  decoding = holdDecoding();
});

afterEach(() => vi.unstubAllGlobals());

function Picker({ maxImages }: { maxImages: number }) {
  const [images, setImages] = useState<ReadonlyArray<MediaChoice>>([]);

  return (
    <ImagesPicker
      kind="grenadeLineupImage"
      label="Image files"
      maxImages={maxImages}
      value={images}
      invalid={false}
      onAdd={(image) => setImages((current) => [...current, image])}
      onRemove={() => {}}
      onMove={() => {}}
      onConvertingChange={() => {}}
    />
  );
}

const choose = async (...fileNames: ReadonlyArray<string>) => {
  const files = await Promise.all(Array.map(fileNames, (name) => pngFile(name, { width: 1 })));
  await page.getByLabelText("Image files").upload(files);
};

const alert = page.getByRole("alert");
const alertText = () => alert.element().textContent;
const converting = page.getByRole("listitem", { name: "Converting image" });

test("choosing more images while some convert keeps the errors already shown", async () => {
  root.render(<Picker maxImages={10} />);
  await choose("broken.png", "slow.png");
  await decoding.refuse("broken.png");
  await expect.poll(alertText).toMatch(/Could not add broken\.png\./);

  await choose("second.png");
  await expect.poll(() => converting.elements().length).toBe(2);
  await expect.poll(alertText).toMatch(/Could not add broken\.png\./);

  await decoding.refuse("second.png");
  await expect.poll(alertText).toMatch(/broken\.png.*second\.png/);

  await decoding.finish("slow.png");
  await expect.poll(() => converting.elements().length).toBe(0);
  await choose("third.png");
  await expect.element(alert).not.toBeInTheDocument();
});

test("the image limit message goes away once a later choice fits, without hiding errors", async () => {
  root.render(<Picker maxImages={2} />);
  await choose("broken.png", "slow.png", "skipped.png");
  await expect.poll(alertText).toMatch(/the limit is 2\. Files skipped: 1\./);
  await decoding.refuse("broken.png");
  await expect.poll(alertText).toMatch(/Could not add broken\.png\./);

  await choose("skipped.png");
  await expect.poll(() => converting.elements().length).toBe(2);
  await expect.poll(alertText).toMatch(/Could not add broken\.png\./);
  await expect.poll(alertText).not.toMatch(/the limit is 2/);
});

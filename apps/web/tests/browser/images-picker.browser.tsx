import { Array, Deferred, Effect } from "effect";
import { useState } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { type ImageConversionError, UnsupportedImage } from "@/features/media/convert-to-webp";
import { ImagesPicker } from "@/features/media/images-picker";
import { MediaChoice } from "@/features/media/media-choice";

import "@/styles.css";

const conversions = vi.hoisted(() => new globalThis.Map<string, unknown>());

const conversionOf = (fileName: string) => {
  const existing = conversions.get(fileName) as
    | Deferred.Deferred<Uint8Array, ImageConversionError>
    | undefined;
  const conversion = existing ?? Deferred.makeUnsafe<Uint8Array, ImageConversionError>();
  conversions.set(fileName, conversion);

  return conversion;
};

vi.mock("@/features/media/convert-to-webp", async (original) => ({
  ...(await original<object>()),
  convertToWebp: (file: File) => Deferred.await(conversionOf(file.name)),
}));

const root = createRoot(document.body.appendChild(document.createElement("div")));

afterEach(() => {
  flushSync(() => root.render(null));
  conversions.clear();
});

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

const choose = (...fileNames: ReadonlyArray<string>) =>
  page
    .getByLabelText("Image files")
    .upload(Array.map(fileNames, (name) => new File(["image"], name, { type: "image/png" })));

const refuse = (fileName: string) =>
  Effect.runPromise(
    Deferred.fail(conversionOf(fileName), new UnsupportedImage({ kind: "grenadeLineupImage" })),
  );

const finish = (fileName: string) =>
  Effect.runPromise(Deferred.succeed(conversionOf(fileName), new Uint8Array(1)));

const alert = page.getByRole("alert");
const alertText = () => alert.element().textContent;
const converting = page.getByRole("listitem", { name: "Converting image" });

test("choosing more images while some convert keeps the errors already shown", async () => {
  root.render(<Picker maxImages={10} />);
  await choose("broken.png", "slow.png");
  await refuse("broken.png");
  await expect.poll(alertText).toMatch(/Could not add broken\.png\./);

  await choose("second.png");
  await expect.poll(() => converting.elements().length).toBe(2);
  await expect.poll(alertText).toMatch(/Could not add broken\.png\./);

  await refuse("second.png");
  await expect.poll(alertText).toMatch(/broken\.png.*second\.png/);

  await finish("slow.png");
  await expect.poll(() => converting.elements().length).toBe(0);
  await choose("third.png");
  await expect.element(alert).not.toBeInTheDocument();
});

test("the image limit message goes away once a later choice fits, without hiding errors", async () => {
  root.render(<Picker maxImages={2} />);
  await choose("broken.png", "slow.png", "skipped.png");
  await expect.poll(alertText).toMatch(/the limit is 2\. Files skipped: 1\./);
  await refuse("broken.png");
  await expect.poll(alertText).toMatch(/Could not add broken\.png\./);

  await choose("skipped.png");
  await expect.poll(() => converting.elements().length).toBe(2);
  await expect.poll(alertText).toMatch(/Could not add broken\.png\./);
  await expect.poll(alertText).not.toMatch(/the limit is 2/);
});

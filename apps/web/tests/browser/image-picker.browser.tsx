import type { MediaChoice } from "@/features/media/media-choice";

import { Option } from "effect";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { ImagePicker } from "@/features/media/image-picker";

import "@/styles.css";

const container = document.body.appendChild(document.createElement("div"));
const root = createRoot(container);

afterEach(() => root.unmount());

function RadarPicker() {
  const [image, setImage] = useState(Option.none<MediaChoice>());

  return (
    <ImagePicker
      kind="radar"
      label="Radar image"
      value={image}
      invalid={false}
      onChange={setImage}
      onBlur={() => {}}
      onConvertingChange={() => {}}
    />
  );
}

test("choosing an SVG for a Radar shows its preview", async () => {
  root.render(<RadarPicker />);
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="10"/>';
  await page
    .getByLabelText("Radar image")
    .upload(new File([svg], "ancient.svg", { type: "image/svg+xml" }));

  await expect.poll(() => container.querySelector("img")?.naturalWidth).toBe(20);
});

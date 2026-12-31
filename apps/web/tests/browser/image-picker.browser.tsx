import type { ImageKind } from "@/features/media/image-formats";
import type { MediaChoice } from "@/features/media/media-choice";

import { Option } from "effect";
import { useState } from "react";
import { expect, test } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { mediaKindRules } from "@cs-grenade/contracts/media";

import { ImagePicker } from "@/features/media/image-picker";
import { createTestRoot } from "./test-root";

import "@/styles.css";

const root = createTestRoot();
const { container } = root;

function Picker({ kind }: { kind: ImageKind }) {
  const [image, setImage] = useState(Option.none<MediaChoice>());

  return (
    <ImagePicker
      kind={kind}
      label="Image"
      value={image}
      invalid={false}
      onChange={setImage}
      onBlur={() => {}}
      onConvertingChange={() => {}}
    />
  );
}

const svg = (content = "") =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="10">${content}</svg>`;

const choose = async (kind: ImageKind, content: string) => {
  root.render(<Picker kind={kind} />);
  await page.getByLabelText("Image").upload(new File([content], "ancient"));
};

const refusal = page.getByRole("alert");

test("choosing an SVG for a Radar shows its preview", async () => {
  await choose("radar", svg());
  await expect.poll(() => container.querySelector("img")?.naturalWidth).toBe(20);
});

test("a Radar's SVG with a script is refused with the reason", async () => {
  await choose("radar", svg("<script/>"));
  await expect
    .element(refusal)
    .toHaveTextContent(
      "Could not use this SVG because it contains scripts or embedded web content. Export it without them.",
    );
});

test("a Radar's SVG over the size limit is refused with the limit", async () => {
  await choose("radar", svg(" ".repeat(mediaKindRules.radar.maxBytes)));
  await expect
    .element(refusal)
    .toHaveTextContent(
      "Could not use this SVG because it is larger than 10 MiB. Simplify it and export it again.",
    );
});

test("a Radar in an unknown format is refused with every format it accepts", async () => {
  await choose("radar", "GIF89a");
  await expect
    .element(refusal)
    .toHaveTextContent(
      "This image format isn't supported. Choose a file in one of these formats: SVG, JPEG, PNG or WebP.",
    );
});

test("a Map logo can't be an SVG", async () => {
  await choose("mapLogo", svg());
  await expect
    .element(refusal)
    .toHaveTextContent(
      "This image format isn't supported. Choose a file in one of these formats: JPEG, PNG or WebP.",
    );
});

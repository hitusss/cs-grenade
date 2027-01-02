import { Array } from "effect";
import { expect } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { pngFile } from "./png-file";

const radarInDialog = (name: string) =>
  page.getByRole("dialog").getByRole("img", { name, exact: true });

export const radarShown = async (name: string) => {
  await expect.element(radarInDialog(name), { timeout: 5000 }).toBeVisible();

  const dialog = page.getByRole("dialog").element();
  await Promise.all(Array.map(dialog.getAnimations(), (animation) => animation.finished));
  await expect.element(page.getByRole("button", { name: "Fit the Radar" })).toBeEnabled();
};

export const clickRadar = async (
  name: string,
  { x, y }: { readonly x: number; readonly y: number },
) => {
  const map = document.querySelector<HTMLElement>("[role=dialog] .leaflet-container")!;
  const image = radarInDialog(name).element().getBoundingClientRect();
  const box = map.getBoundingClientRect();

  await page.elementLocator(map).click({
    position: {
      x: image.left - box.left + image.width * x,
      y: image.top - box.top + image.height * y,
    },
  });
};

export const addImage = async ({ width }: { readonly width: number }) =>
  page.getByLabelText("Image files").upload(await pngFile("aim.png", { width }));

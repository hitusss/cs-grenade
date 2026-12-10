import { createRoot } from "react-dom/client";
import { afterEach, expect, test } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { MapView } from "@/features/maps/map-view";

import "@/styles.css";

const radarImage = (color: string) => {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const context = canvas.getContext("2d")!;
  context.fillStyle = color;
  context.fillRect(0, 0, 256, 256);
  return canvas.toDataURL("image/png");
};

const radars = [
  { id: "upper", name: "Upper", imageUrl: radarImage("#23314a") },
  { id: "lower", name: "Lower", imageUrl: radarImage("#3a2a4a") },
];

const container = document.body.appendChild(document.createElement("div"));
container.style.cssText = "width: 400px; height: 400px; display: flex;";
let root = createRoot(container);
afterEach(() => {
  root.unmount();
  root = createRoot(container);
});

function Harness() {
  return <MapView className="flex-1" radars={radars} />;
}

/** Leaflet loads lazily and the Radar's image before it shows, which can take a while. */
const shown = (name: string) => expect.poll(shownRadar, { timeout: 5_000 }).toBe(name);

const shownRadar = () => container.querySelector("img.leaflet-image-layer")?.getAttribute("alt");

/** Leaflet ignores zoom requests while a zoom animates, as a Member clicking would see. */
const afterZoom = () => new Promise((resolve) => setTimeout(resolve, 350));

test("shows one Radar at a time, switching up and down", async () => {
  root.render(<Harness />);
  await shown("Upper");
  await expect.element(page.getByRole("button", { name: "Show the Radar above" })).toBeDisabled();

  await page.getByRole("button", { name: "Show the Radar below" }).click();
  await shown("Lower");
  expect(container.querySelectorAll("img.leaflet-image-layer")).toHaveLength(1);
  await expect.element(page.getByRole("button", { name: "Show the Radar below" })).toBeDisabled();
  const radarSelect = page.getByRole("combobox", { name: "Radar" }).element();
  expect(radarSelect.textContent).toContain("Lower");
});

test("zooms in and out within limits, and fits the Radar again", async () => {
  root.render(<Harness />);
  const zoomOut = page.getByRole("button", { name: "Zoom out" });
  await expect.element(zoomOut).toBeEnabled();
  for (let i = 0; i < 2; i++) {
    await zoomOut.click();
    await afterZoom();
  }
  await expect.element(zoomOut).toBeDisabled();
  await page.getByRole("button", { name: "Fit the Radar" }).click();
  await afterZoom();
  await expect.element(zoomOut).toBeEnabled();
  const zoomIn = page.getByRole("button", { name: "Zoom in" });
  // The limit is 5 levels past the fitted view, half a level per click.
  for (let i = 0; i < 10; i++) {
    await expect.element(zoomIn).toBeEnabled();
    await zoomIn.click();
    await afterZoom();
  }
  await expect.element(zoomIn).toBeDisabled();
});

test("keeps the Radar centered and fitted while the view resizes, until the Member zooms", async () => {
  container.style.cssText = "width: 200px; height: 120px; display: flex;";
  try {
    root.render(<Harness />);
    await shown("Upper");
    container.style.cssText = "width: 400px; height: 300px; display: flex;";

    const image = () => container.querySelector("img.leaflet-image-layer")!.getBoundingClientRect();
    const view = () => container.querySelector(".leaflet-container")!.getBoundingClientRect();
    const centerOffset = () => ({
      x: image().left + image().width / 2 - (view().left + view().width / 2),
      y: image().top + image().height / 2 - (view().top + view().height / 2),
    });
    // The square Radar fills the view's height, rounded down to a quarter zoom level.
    await expect.poll(() => image().height).toBeGreaterThan(view().height / 2 ** 0.25);
    expect(image().height).toBeLessThanOrEqual(view().height);
    await afterZoom();
    expect(Math.abs(centerOffset().x)).toBeLessThan(2);
    expect(Math.abs(centerOffset().y)).toBeLessThan(2);

    await page.getByRole("button", { name: "Zoom in" }).click();
    await afterZoom();
    const zoomed = image().width;
    container.style.cssText = "width: 380px; height: 290px; display: flex;";
    await afterZoom();
    expect(image().width).toBe(zoomed);
  } finally {
    container.style.cssText = "width: 400px; height: 400px; display: flex;";
  }
});

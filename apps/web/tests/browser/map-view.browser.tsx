import { createRoot } from "react-dom/client";
import { useMapEvents } from "react-leaflet";
import { afterEach, beforeAll, expect, test, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { MapLine, MapMarker } from "@/features/maps/map-marker";
import { MapView, preloadMapCanvas } from "@/features/maps/map-view";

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

beforeAll(async () => {
  await preloadMapCanvas();
});

afterEach(() => {
  root.unmount();
  root = createRoot(container);
});

const zoomEnded = vi.fn();
const resized = vi.fn();

function ObserveMap() {
  useMapEvents({ zoomend: zoomEnded, resize: resized });
  return null;
}

function Harness() {
  return <MapView className="flex-1" radars={radars} overlays={() => <ObserveMap />} />;
}

const shown = (name: string) => expect.poll(shownRadar, { timeout: 5_000 }).toBe(name);

const shownRadar = () => container.querySelector("img.leaflet-image-layer")?.getAttribute("alt");

const zoom = async (button: { click(): Promise<void> }) => {
  const before = zoomEnded.mock.calls.length;
  await button.click();
  await expect.poll(() => zoomEnded.mock.calls.length).toBeGreaterThan(before);
};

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
    await zoom(zoomOut);
  }
  await expect.element(zoomOut).toBeDisabled();
  await zoom(page.getByRole("button", { name: "Fit the Radar" }));
  await expect.element(zoomOut).toBeEnabled();
  const zoomIn = page.getByRole("button", { name: "Zoom in" });
  for (let i = 0; i < 10; i++) {
    await expect.element(zoomIn).toBeEnabled();
    await zoom(zoomIn);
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
    await expect.poll(() => image().height).toBeGreaterThan(view().height / 2 ** 0.25);
    expect(image().height).toBeLessThanOrEqual(view().height);
    await expect.poll(() => Math.abs(centerOffset().x)).toBeLessThan(2);
    await expect.poll(() => Math.abs(centerOffset().y)).toBeLessThan(2);

    await zoom(page.getByRole("button", { name: "Zoom in" }));
    const zoomed = image().width;
    const before = resized.mock.calls.length;
    container.style.cssText = "width: 380px; height: 290px; display: flex;";
    await expect.poll(() => resized.mock.calls.length).toBeGreaterThan(before);
    expect(image().width).toBe(zoomed);
  } finally {
    container.style.cssText = "width: 400px; height: 400px; display: flex;";
  }
});

const radarRect = () => container.querySelector("img.leaflet-image-layer")!.getBoundingClientRect();

const fractionOf = (element: Element) => {
  const box = element.getBoundingClientRect();
  const image = radarRect();

  return {
    x: (box.left + box.width / 2 - image.left) / image.width,
    y: (box.top + box.height / 2 - image.top) / image.height,
  };
};

test("draws markers where they sit on the Radar shown, and clicking one selects it", async () => {
  const onSelect = vi.fn();
  root.render(
    <MapView
      className="flex-1"
      radars={radars}
      overlays={(radarId) =>
        radarId === "upper" && (
          <>
            <MapMarker point={{ x: 0.25, y: 0.75 }} label="Window" onSelect={onSelect}>
              <span className="block size-4 bg-primary" />
            </MapMarker>
            <MapMarker point={{ x: 0.5, y: 0.5 }} label="Shown only">
              <span className="block size-4 bg-primary" />
            </MapMarker>
            <MapLine from={{ x: 0.25, y: 0.75 }} to={{ x: 0.5, y: 0.5 }} />
          </>
        )
      }
    />,
  );
  await shown("Upper");
  const marker = page.getByRole("button", { name: "Window" });
  await expect.element(marker).toBeVisible();
  await expect.poll(() => fractionOf(marker.element()).x).toBeCloseTo(0.25, 2);
  await expect.poll(() => fractionOf(marker.element()).y).toBeCloseTo(0.75, 2);
  await expect.element(page.getByRole("img", { name: "Shown only" })).toBeVisible();
  expect(container.querySelectorAll("path.stroke-primary")).toHaveLength(1);

  await marker.click();
  expect(onSelect).toHaveBeenCalledTimes(1);

  await page.getByRole("button", { name: "Show the Radar below" }).click();
  await shown("Lower");
  await expect.element(marker).not.toBeInTheDocument();
  expect(container.querySelectorAll("path.stroke-primary")).toHaveLength(0);
});

test("clicking the Radar picks a point as fractions of its size, but not through a marker", async () => {
  const onPointSelect = vi.fn();
  const onSelect = vi.fn();
  root.render(
    <MapView
      className="flex-1"
      radars={radars}
      placingMarker
      onPointSelect={onPointSelect}
      overlays={() => (
        <MapMarker point={{ x: 0.75, y: 0.25 }} label="Jungle" onSelect={onSelect}>
          <span className="block size-6" />
        </MapMarker>
      )}
    />,
  );
  await shown("Upper");
  await expect.element(page.getByRole("button", { name: "Jungle" })).toBeVisible();
  const image = radarRect();
  await page.elementLocator(container.querySelector(".leaflet-container")!).click({
    position: {
      x: image.left - container.getBoundingClientRect().left + image.width * 0.5,
      y: image.top - container.getBoundingClientRect().top + image.height * 0.25,
    },
  });
  expect(onPointSelect).toHaveBeenCalledTimes(1);
  const [radarId, point] = onPointSelect.mock.calls[0]!;
  expect(radarId).toBe("upper");
  expect(point.x).toBeCloseTo(0.5, 1);
  expect(point.y).toBeCloseTo(0.25, 1);

  await page.getByRole("button", { name: "Jungle" }).click();
  expect(onSelect).toHaveBeenCalledTimes(1);
  expect(onPointSelect).toHaveBeenCalledTimes(1);
});

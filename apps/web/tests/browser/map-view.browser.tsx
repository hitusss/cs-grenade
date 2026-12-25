import { createRoot } from "react-dom/client";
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

const shown = (name: string) => expect.poll(shownRadar, { timeout: 5_000 }).toBe(name);

const shownRadar = () => container.querySelector("img.leaflet-image-layer")?.getAttribute("alt");

test("shows one Radar at a time, switching up and down", async () => {
  root.render(<MapView className="flex-1" radars={radars} />);
  await shown("Upper");
  await expect.element(page.getByRole("button", { name: "Show the Radar above" })).toBeDisabled();

  await page.getByRole("button", { name: "Show the Radar below" }).click();
  await shown("Lower");
  expect(container.querySelectorAll("img.leaflet-image-layer")).toHaveLength(1);
  await expect.element(page.getByRole("button", { name: "Show the Radar below" })).toBeDisabled();
  const radarSelect = page.getByRole("combobox", { name: "Radar" }).element();
  expect(radarSelect.textContent).toContain("Lower");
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

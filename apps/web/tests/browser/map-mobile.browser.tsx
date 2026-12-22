import { createRoot } from "react-dom/client";
import { afterEach, expect, test } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { ThrowPositionMarker } from "@/features/grenade-lineups/markers";
import { MapView } from "@/features/maps/map-view";

import "@/styles.css";

const container = document.body.appendChild(document.createElement("div"));
container.style.width = "260px";
const imageUrl = document.createElement("canvas").toDataURL();

const radars = [
  { id: "upper", name: "Upper floor overlooking the courtyard", imageUrl },
  { id: "lower", name: "Lower", imageUrl },
];

let root = createRoot(container);

afterEach(() => {
  root.unmount();
  root = createRoot(container);
});

test("long Radar names leave room for both floor and zoom controls", async () => {
  root.render(<MapView radars={radars} />);

  const below = page.getByRole("button", { name: "Show the Radar below" });
  await expect.element(below).toBeEnabled();

  const zoom = page.getByRole("button", { name: "Zoom in" });
  expect(below.element().getBoundingClientRect().right).toBeLessThan(
    zoom.element().getBoundingClientRect().left,
  );

  await below.click();
  await expect.element(below).toBeDisabled();
});

test("a large group of Grenade Lineups is scrollable within the viewport", async () => {
  await page.viewport(320, 568);

  const grenadeLineups = globalThis.Array.from({ length: 60 }, (_, i) => ({
    id: globalThis.String(i),
    name: `Choice ${i}`,
    grenade: "smoke" as const,
  }));

  root.render(
    <MapView
      radars={radars}
      overlays={() => (
        <ThrowPositionMarker
          point={{ x: 0.5, y: 0.5 }}
          label="Choices"
          grenadeLineups={grenadeLineups}
        />
      )}
    />,
  );
  await page.getByRole("button", { name: "Choices" }).click();

  const popup = page.getByRole("dialog");
  await expect.element(popup).toBeVisible();
  expect(popup.element().getBoundingClientRect().right).toBeLessThanOrEqual(window.innerWidth);
  expect(popup.element().getBoundingClientRect().left).toBeGreaterThanOrEqual(0);
  expect(popup.element().clientHeight).toBeLessThan(window.innerHeight);

  await page.getByRole("button", { name: "Choice 59" }).click();
  await expect.element(popup).not.toBeInTheDocument();
});

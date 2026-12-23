import type { Grenade } from "@cs-grenade/contracts/grenades";
import type { Side } from "@cs-grenade/contracts/sides";
import type { GrenadeLineup } from "@cs-grenade/sync";
import type { LandingSpotWithGrenadeLineups } from "@/features/grenade-lineups/grenade-lineup-overlays";

import { Array } from "effect";
import { useState } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import {
  defaultFilter,
  filterLandingSpots,
  type GrenadeLineupFilter,
} from "@/features/grenade-lineups/grenade-lineup-filter";
import { GrenadeLineupFilterBar } from "@/features/grenade-lineups/grenade-lineup-filter-bar";
import { GrenadeLineupOverlays } from "@/features/grenade-lineups/grenade-lineup-overlays";
import { MapView, preloadMapCanvas } from "@/features/maps/map-view";

import "@/styles.css";

const radarImage = () => {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const context = canvas.getContext("2d")!;
  context.fillStyle = "#23314a";
  context.fillRect(0, 0, 256, 256);

  return canvas.toDataURL("image/png");
};

const radars = [
  { id: "upper", name: "Upper", imageUrl: radarImage() },
  { id: "lower", name: "Lower", imageUrl: radarImage() },
];

const grenadeLineup = (
  id: string,
  {
    grenade,
    side,
    throwX = 0.1,
    throwRadarId = "upper",
  }: {
    readonly grenade: Grenade;
    readonly side: Side;
    readonly throwX?: number;
    readonly throwRadarId?: string;
  },
): GrenadeLineup => ({
  id,
  landingSpotId: "",
  name: `Grenade Lineup ${id}`,
  grenade,
  side,
  throwRadarId,
  throwX,
  throwY: 0.9,
  mouseButton: "left",
  jumpThrow: false,
  movement: "standing",
  otherMovement: null,
  airTime: null,
  description: null,
  videoMediaId: null,
  createdById: "author",
  createdAt: 0,
  updatedAt: 0,
  version: 1,
});

const landingSpotWith = (
  id: string,
  {
    radarId,
    grenadeLineups,
  }: { readonly radarId: string; readonly grenadeLineups: ReadonlyArray<GrenadeLineup> },
): LandingSpotWithGrenadeLineups => ({
  id,
  radarId,
  name: id,
  x: 0.5,
  y: 0.5,
  createdAt: 0,
  updatedAt: 0,
  grenadeLineups,
});

const landingSpots = [
  landingSpotWith("Window", {
    radarId: "upper",
    grenadeLineups: [
      grenadeLineup("t-smoke", { grenade: "smoke", side: "t", throwX: 0.1 }),
      grenadeLineup("any-smoke", { grenade: "smoke", side: "any", throwX: 0.2 }),
      grenadeLineup("ct-smoke", { grenade: "smoke", side: "ct", throwX: 0.3 }),
      grenadeLineup("from-below", {
        grenade: "smoke",
        side: "t",
        throwX: 0.4,
        throwRadarId: "lower",
      }),
    ],
  }),
  landingSpotWith("Jungle", {
    radarId: "upper",
    grenadeLineups: [grenadeLineup("ct-flash", { grenade: "flash", side: "ct" })],
  }),
  landingSpotWith("Ramp", {
    radarId: "lower",
    grenadeLineups: [grenadeLineup("lower-smoke", { grenade: "smoke", side: "t" })],
  }),
  landingSpotWith("Stairs", {
    radarId: "upper",
    grenadeLineups: [
      grenadeLineup("stairs-a", { grenade: "molotov", side: "t", throwX: 0.6 }),
      grenadeLineup("stairs-b", { grenade: "molotov", side: "ct", throwX: 0.6 }),
      grenadeLineup("stairs-c", { grenade: "molotov", side: "t", throwX: 0.2 }),
    ],
  }),
];

const container = document.body.appendChild(document.createElement("div"));
container.style.cssText = "width: 500px; height: 600px; display: flex; flex-direction: column;";
let root = createRoot(container);

afterEach(() => {
  root.unmount();
  root = createRoot(container);
});

function Harness({ onOpenGrenadeLineup }: { onOpenGrenadeLineup: (id: string) => void }) {
  const [filter, setFilter] = useState<GrenadeLineupFilter>(defaultFilter);
  const [selected, setSelected] = useState<string>();
  const [radarId, setRadarId] = useState("upper");
  const shown = filterLandingSpots(landingSpots, filter);

  return (
    <>
      <GrenadeLineupFilterBar filter={filter} onChange={setFilter} />
      <MapView
        className="flex-1"
        radars={radars}
        radarId={radarId}
        onRadarChange={setRadarId}
        onPointSelect={selected === undefined ? undefined : () => setSelected(undefined)}
        overlays={(radarId) => (
          <GrenadeLineupOverlays
            radarId={radarId}
            radars={radars}
            landingSpots={shown}
            filter={filter}
            selectedLandingSpotId={selected}
            onSelectLandingSpot={setSelected}
            onShowRadar={setRadarId}
            onOpenGrenadeLineup={onOpenGrenadeLineup}
          />
        )}
      />
    </>
  );
}

const landingSpot = (name: string) => page.getByRole("button", { name: new RegExp(`^${name}, `) });

const lines = () => container.querySelectorAll("path.stroke-primary").length;

const throwPosition = (name: string) => page.getByRole("button", { name, exact: true });

test("a preloaded Map renders without suspending on its first markers or lines", async () => {
  await preloadMapCanvas();
  flushSync(() => root.render(<Harness onOpenGrenadeLineup={() => {}} />));
  expect(container.querySelector(".leaflet-container")).not.toBeNull();
  await expect.poll(() => container.querySelector("img.leaflet-image-layer")).not.toBeNull();
  const windowMarker = landingSpot("Window").element();
  if (!(windowMarker instanceof HTMLButtonElement)) {
    throw new Error("Expected a Landing Spot button");
  }

  flushSync(() => windowMarker.click());
  expect(throwPosition("Grenade Lineup t-smoke").elements()).toHaveLength(1);
  expect(lines()).toBe(3);
});

test("filters by Side and Grenade, in order, starting from Any Side and Smoke", async () => {
  root.render(<Harness onOpenGrenadeLineup={() => {}} />);
  const namesIn = (group: string) => () =>
    Array.map(page.getByRole("group", { name: group }).getByRole("button").elements(), (button) =>
      button.getAttribute("aria-label"),
    );
  await expect.poll(namesIn("Side")).toEqual(["Any Side", "CT", "T"]);
  await expect.poll(namesIn("Grenade")).toEqual(["Smoke", "Flash", "Molotov", "HE"]);
  await expect
    .element(page.getByRole("button", { name: "Any Side" }))
    .toHaveAttribute("aria-pressed", "true");
  await expect
    .element(page.getByRole("button", { name: "Smoke" }))
    .toHaveAttribute("aria-pressed", "true");

  await expect.element(landingSpot("Window")).toHaveAccessibleName("Window, 4 Grenade Lineups");
  await expect.element(landingSpot("Jungle")).not.toBeInTheDocument();
  await expect.element(landingSpot("Ramp")).not.toBeInTheDocument();

  await page.getByRole("button", { name: "Flash" }).click();
  await expect.element(landingSpot("Jungle")).toBeVisible();
  await expect.element(landingSpot("Window")).not.toBeInTheDocument();

  await page.getByRole("button", { name: "Smoke" }).click();
  await page.getByRole("button", { name: "T", exact: true }).click();
  await expect.element(landingSpot("Window")).toHaveAccessibleName("Window, 3 Grenade Lineups");
});

test("selecting a Landing Spot shows only it and its Throw Positions, which open guides", async () => {
  const onOpenGrenadeLineup = vi.fn();
  root.render(<Harness onOpenGrenadeLineup={onOpenGrenadeLineup} />);
  await landingSpot("Window").click();

  await expect.element(throwPosition("Grenade Lineup t-smoke")).toBeVisible();
  await expect.element(throwPosition("Grenade Lineup any-smoke")).toBeVisible();
  await expect.element(throwPosition("Grenade Lineup ct-smoke")).toBeVisible();
  await expect.element(landingSpot("Window")).toHaveAttribute("aria-pressed", "true");
  await expect.poll(lines).toBe(3);

  await throwPosition("Grenade Lineup any-smoke").click();
  expect(onOpenGrenadeLineup).toHaveBeenCalledWith("any-smoke");

  await landingSpot("Window").click();
  await expect.element(throwPosition("Grenade Lineup t-smoke")).not.toBeInTheDocument();
  await expect.poll(lines).toBe(0);
});

test("a Landing Spot's Throw Positions on other Radars show there, with it faded below", async () => {
  root.render(<Harness onOpenGrenadeLineup={() => {}} />);
  await landingSpot("Window").click();
  await expect.element(throwPosition("Grenade Lineup t-smoke")).toBeVisible();
  await expect.element(throwPosition("Grenade Lineup from-below")).not.toBeInTheDocument();

  await page.getByRole("button", { name: "Show the Radar below" }).click();
  await expect.element(throwPosition("Grenade Lineup from-below")).toBeVisible();
  await expect.element(throwPosition("Grenade Lineup t-smoke")).not.toBeInTheDocument();
  await expect.element(landingSpot("Ramp")).not.toBeInTheDocument();
  await expect.poll(lines).toBe(1);

  await page.getByRole("button", { name: "Window, on Upper" }).click();
  await expect.element(throwPosition("Grenade Lineup t-smoke")).toBeVisible();
});

test("Grenade Lineups thrown from the same place share a Throw Position listing them", async () => {
  const onOpenGrenadeLineup = vi.fn();
  root.render(<Harness onOpenGrenadeLineup={onOpenGrenadeLineup} />);
  await page.getByRole("button", { name: "Molotov" }).click();
  await landingSpot("Stairs").click();

  const shared = throwPosition("2 Grenade Lineups thrown from here");
  await expect.element(shared).toBeVisible();
  await expect.element(throwPosition("Grenade Lineup stairs-c")).toBeVisible();
  await expect.element(throwPosition("Grenade Lineup stairs-a")).not.toBeInTheDocument();
  await expect.poll(lines).toBe(2);

  await shared.click();
  const list = page.getByRole("list", { name: "2 Grenade Lineups thrown from here" });
  await expect
    .poll(() => Array.map(list.getByRole("button").elements(), (button) => button.textContent))
    .toEqual(["Grenade Lineup stairs-a", "Grenade Lineup stairs-b"]);
  await list.getByRole("button", { name: "Grenade Lineup stairs-b" }).click();
  expect(onOpenGrenadeLineup).toHaveBeenCalledWith("stairs-b");
  await expect.element(list).not.toBeInTheDocument();
  await expect.element(landingSpot("Stairs")).toHaveAttribute("aria-pressed", "true");
});

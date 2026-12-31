import { Array } from "effect";
import { StrictMode, useState, type ReactNode } from "react";
import { afterEach, expect, test, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { Drawing, drawingLimits, type Drawings } from "@cs-grenade/contracts/drawing";
import { RadarId } from "@cs-grenade/contracts/maps";

import { MapView } from "@/features/maps/map-view";
import { TacticBoard } from "@/features/tactics/tactic-board";
import { createTestRoot } from "./test-root";

import "@/styles.css";

const imageUrl = document.createElement("canvas").toDataURL();

const radars = [
  { id: "upper", name: "Upper", imageUrl },
  { id: "lower", name: "Lower", imageUrl },
];

function Board({ initialDrawings = [] }: { initialDrawings?: Drawings }) {
  const [drawings, setDrawings] = useState(initialDrawings);
  return (
    <TacticBoard
      radars={radars}
      landingSpots={[]}
      drawings={drawings}
      onChange={setDrawings}
      onOpen={() => {}}
    />
  );
}

const root = createTestRoot();
const { container } = root;

afterEach(() => {
  vi.restoreAllMocks();
});

test("open Tactics from a loaded Map, switch to editing, then return to the Map", async () => {
  container.style.width = "460px";
  const render = (view: ReactNode) => root.render(<StrictMode>{view}</StrictMode>);
  const radar = page.getByRole("img", { name: "Upper", exact: true });

  render(<MapView radars={radars} />);
  await expect.element(radar, { timeout: 10_000 }).toBeVisible();

  render(<TacticBoard radars={radars} drawings={[]} landingSpots={[]} onOpen={() => {}} />);
  await expect
    .poll(() => container.querySelector("svg.leaflet-image-layer"), { timeout: 10_000 })
    .toBeTruthy();

  render(<Board />);
  await page.getByRole("button", { name: "Pen" }).click();
  await expect.poll(() => container.querySelector("svg.leaflet-image-layer rect")).toBeTruthy();

  render(<MapView radars={radars} />);
  await expect.poll(() => container.querySelector("svg.leaflet-image-layer")).toBeNull();
  await expect.element(radar).toBeVisible();
});

test("Select shows handles only on the active drawing and supports moving and resizing", async () => {
  container.style.width = "380px";
  const click = (name: string) => page.getByRole("button", { name, exact: true }).click();

  root.render(<Board />);
  await click("Arrow");

  const surface = () => container.querySelector("svg.leaflet-image-layer rect");
  await expect.poll(surface, { timeout: 10000 }).toBeTruthy();

  const rect = surface();
  if (!rect) {
    throw new Error("Missing drawing surface");
  }

  await userEvent.dragAndDrop(rect, rect, {
    sourcePosition: { x: 50, y: 60 },
    targetPosition: { x: 140, y: 90 },
  });

  const line = () => container.querySelector("line[marker-end]");
  await expect.poll(() => line()?.getAttribute("stroke")).toBe("#ffffff");

  await click("Text");

  const textSurface = surface();
  if (!textSurface) {
    throw new Error("Missing text surface");
  }

  await page.elementLocator(textSurface).click();
  await userEvent.keyboard("Hold{Enter}");

  await click("Select");

  const map = container.querySelector(".leaflet-container");
  const arrow = line();
  if (!map || !arrow) {
    throw new Error("Missing arrow");
  }

  const start = arrow.getBoundingClientRect();
  expect(container.querySelectorAll("[data-handle]")).toHaveLength(0);

  const shaft = container.querySelector('line[stroke="transparent"]');
  if (!shaft) {
    throw new Error("Missing arrow shaft");
  }

  await page.elementLocator(shaft).click();
  expect(container.querySelectorAll("[data-handle]")).toHaveLength(2);

  await userEvent.dragAndDrop(shaft, map, {
    targetPosition: { x: 160, y: 140 },
  });
  await expect.poll(() => arrow.getBoundingClientRect().x).toBeGreaterThan(start.x + 20);
  expect(arrow.getBoundingClientRect().width).toBeCloseTo(start.width, 0);
  await page.getByText("Hold").click();
  expect(container.querySelectorAll("[data-handle]")).toHaveLength(1);

  const label = page.getByText("Hold").element();
  const left = label.getBoundingClientRect().left;

  await userEvent.dragAndDrop(label, map, { targetPosition: { x: 80, y: 215 } });
  await expect.poll(() => label.getBoundingClientRect().left).toBeLessThan(left - 20);
  await click("Undo drawing");
  expect(label.getBoundingClientRect().left).toBeCloseTo(left, 0);
  await click("Undo drawing");
  expect(arrow.getBoundingClientRect().x).toBeCloseTo(start.x, 0);
  await page.getByText("Hold").click();

  const resize = container.querySelector('[data-handle="resize"]');
  if (!resize) {
    throw new Error("Missing text resize handle");
  }

  const originalWidth = label.getBoundingClientRect().width;

  await userEvent.dragAndDrop(resize, map, { targetPosition: { x: 265, y: 153 } });
  await expect.poll(() => label.getBoundingClientRect().width).toBeGreaterThan(originalWidth + 5);
  await click("Undo drawing");
  expect(label.getBoundingClientRect().width).toBeCloseTo(originalWidth, 0);
  await page.getByText("Hold").dblClick();

  const editor = page.getByRole("textbox", { name: "Radar text" });
  await expect.element(editor).toHaveFocus();
  await editor.fill("Wait");
  await userEvent.keyboard("{Enter}");
  await expect.element(page.getByText("Wait", { exact: true })).toBeVisible();
  await userEvent.keyboard("{Escape}");
  await expect.poll(() => container.querySelectorAll("[data-handle]").length).toBe(0);
  await page.elementLocator(shaft).click();

  const tail = container.querySelector('[data-handle="from"]');
  const head = container.querySelector('[data-handle="to"]');
  if (!tail || !head) {
    throw new Error("Missing arrow handles");
  }

  const end = arrow.getAttribute("x2");
  expect(tail.getBoundingClientRect().width).toBeCloseTo(44, 0);

  await userEvent.dragAndDrop(tail, map, {
    sourcePosition: { x: 22, y: 5 },
    targetPosition: { x: 85, y: 180 },
  });
  expect(arrow.getAttribute("x2")).toBe(end);
  expect(arrow.getBoundingClientRect().x).toBeGreaterThan(start.x + 10);
  const origin = arrow.getAttribute("x1");

  await userEvent.dragAndDrop(head, map, {
    sourcePosition: { x: 22, y: 39 },
    targetPosition: { x: 260, y: 210 },
  });
  expect(arrow.getAttribute("x1")).toBe(origin);
  expect(arrow.getAttribute("x2")).not.toBe(end);

  const width = arrow.getBoundingClientRect().width;

  await click("Zoom in");
  await expect.poll(() => arrow.getBoundingClientRect().width).toBeGreaterThan(width + 10);
  await expect.poll(() => head.getBoundingClientRect().width).toBeCloseTo(44, 0);
});

test("drawings stay on their Radar across tool changes, undo and redo", async () => {
  container.style.width = "460px";
  const click = (name: string) => page.getByRole("button", { name, exact: true }).click();

  root.render(<Board />);

  await click("Text");
  const toolbar = page
    .getByRole("group", { name: "Drawing tools" })
    .element()
    .getBoundingClientRect();

  const radar = container.querySelector(".leaflet-container")?.getBoundingClientRect();
  if (!radar) {
    throw new Error("Missing Radar");
  }

  expect(toolbar.left + toolbar.width / 2).toBeCloseTo(radar.left + radar.width / 2, 0);
  expect(toolbar.top).toBeGreaterThan(radar.top);
  expect(toolbar.top).toBeLessThan(radar.top + 64);
  expect(toolbar.left + toolbar.width).toBeLessThan(
    page.getByRole("button", { name: "Zoom in" }).element().getBoundingClientRect().left,
  );

  const editor = page.getByRole("textbox", { name: "Radar text" });
  await expect.element(editor).not.toBeInTheDocument();

  const surface = () => container.querySelector("svg.leaflet-image-layer rect");
  await expect.poll(surface).toBeTruthy();

  const rect = surface();
  if (!rect) {
    throw new Error("Missing drawing surface");
  }

  await page.elementLocator(rect).click();
  await expect.element(editor).toHaveFocus();
  await userEvent.keyboard("Wait here");

  const typed = editor.element().getBoundingClientRect();
  await userEvent.keyboard("{Enter}");

  const label = page.getByText("Wait here");
  await expect.element(editor).not.toBeInTheDocument();
  await expect.element(label).toBeVisible();

  const saved = label.element().getBoundingClientRect();
  expect(saved.x).toBeCloseTo(typed.x, 0);
  expect(saved.y).toBeCloseTo(typed.y, 0);
  expect(saved.width).toBeCloseTo(typed.width, 0);
  await label.click();
  await expect.element(editor).toHaveTextContent("Wait here");
  await editor.fill("Cancel this");
  await userEvent.keyboard("{Escape}");
  await label.click();
  await editor.fill("Hold here");
  await click("Pan");
  await expect.element(page.getByText("Hold here")).toBeVisible();
  await click("Undo drawing");
  await expect.element(label).toBeVisible();
  await click("Show the Radar below");
  await expect.element(label).not.toBeInTheDocument();
  await click("Show the Radar above");
  await expect.element(label).toBeVisible();
  await click("Undo drawing");
  await expect.element(label).not.toBeInTheDocument();
  await click("Redo drawing");
  await expect.element(label).toBeVisible();
  await click("Pen");
  await expect.poll(surface).toBeTruthy();

  const pen = surface();
  if (!pen) {
    throw new Error("Missing drawing surface");
  }

  await page.elementLocator(pen).click();
  await expect.poll(() => container.querySelector("svg polyline")).toBeTruthy();
});

test("selecting one of two identical drawings shows handles only on that one", async () => {
  container.style.width = "380px";
  const arrow = () =>
    Drawing.cases.Arrow.make({
      radarId: RadarId.make("upper"),
      color: "#ffffff",
      from: { x: 0.2, y: 0.3 },
      to: { x: 0.8, y: 0.7 },
    });

  root.render(<Board initialDrawings={[arrow(), arrow()]} />);
  await page.getByRole("button", { name: "Select", exact: true }).click();
  const shafts = () => container.querySelectorAll('line[stroke="transparent"]');
  await expect.poll(shafts, { timeout: 10_000 }).toHaveLength(2);

  await page.elementLocator(shafts().item(1)).click();
  await expect.poll(() => container.querySelectorAll("[data-handle]").length).toBe(2);
});

test("a Pen line that reaches its limit says so until a new line starts", async () => {
  root.render(<Board />);
  await page.getByRole("button", { name: "Pen" }).click();
  const surface = () => container.querySelector("svg.leaflet-image-layer rect");
  await expect.poll(surface, { timeout: 10_000 }).toBeTruthy();

  const rect = surface();
  if (!rect) {
    throw new Error("Missing drawing surface");
  }

  const { left, top } = rect.getBoundingClientRect();
  const send = (type: string, offset: number) =>
    rect.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        isPrimary: true,
        pointerId: 1,
        button: 0,
        clientX: left + 20 + offset,
        clientY: top + 80,
      }),
    );
  vi.spyOn(Element.prototype, "setPointerCapture").mockImplementation(() => {});
  send("pointerdown", 0);
  for (const step of Array.range(1, drawingLimits.points)) {
    send("pointermove", step % 100);
  }

  const alert = page.getByRole("alert");
  await expect
    .element(alert)
    .toHaveTextContent(
      "This Pen line stopped because it reached the limit of 2,048 points. Start a new line to continue.",
    );
  send("pointerup", 0);
  await expect.element(alert).toBeVisible();

  send("pointerdown", 0);
  await expect.element(alert).not.toBeInTheDocument();
});

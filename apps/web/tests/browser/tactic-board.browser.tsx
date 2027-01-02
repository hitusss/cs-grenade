import type { Drawings } from "@cs-grenade/contracts/drawing";
import type { ReactNode } from "react";

import { Array } from "effect";
import { StrictMode, useState } from "react";
import { afterEach, expect, test, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { Drawing, drawingLimits } from "@cs-grenade/contracts/drawing";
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

const choose = (name: string) => page.getByRole("button", { name, exact: true }).click();

const shapeOf = (selector: string) =>
  vi.waitFor(
    () => {
      const shape = container.querySelector(selector);
      if (!shape) {
        throw new Error(`The Radar doesn't show ${selector}.`);
      }

      return shape;
    },
    { timeout: 10_000 },
  );

const drawingSurface = () => shapeOf("svg.leaflet-image-layer rect");

const handles = () => container.querySelectorAll("[data-handle]");

const boxOf = (element: Element) => element.getBoundingClientRect();

const radarId = RadarId.make("upper");

const arrow = Drawing.cases.Arrow.make({
  radarId,
  color: "#ffffff",
  from: { x: 0.15, y: 0.2 },
  to: { x: 0.6, y: 0.35 },
});

const hold = Drawing.cases.Text.make({
  radarId,
  color: "#ffffff",
  at: { x: 0.4, y: 0.6 },
  text: "Hold",
});

const startSelecting = async (drawings: Drawings) => {
  container.style.width = "380px";
  root.render(<Board initialDrawings={drawings} />);
  await choose("Select");
  const radar = await shapeOf(".leaflet-container");

  return {
    moveTo: (drawing: Element, targetPosition: { readonly x: number; readonly y: number }) =>
      userEvent.dragAndDrop(drawing, radar, { targetPosition }),
  };
};

const selectArrow = async () => userEvent.click(await shapeOf('line[stroke="transparent"]'));

const startTyping = async (drawings: Drawings = []) => {
  container.style.width = "460px";
  root.render(<Board initialDrawings={drawings} />);
  await choose("Text");
  await drawingSurface();
};

const radarText = page.getByRole("textbox", { name: "Radar text" });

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

test("dragging with the Arrow tool draws an arrow", async () => {
  container.style.width = "380px";
  root.render(<Board />);
  await choose("Arrow");
  const surface = await drawingSurface();

  await userEvent.dragAndDrop(surface, surface, {
    sourcePosition: { x: 50, y: 60 },
    targetPosition: { x: 140, y: 90 },
  });

  const line = await shapeOf("line[marker-end]");
  expect(line.getAttribute("stroke")).toBe("#ffffff");
});

test("clicking with the Pen draws a dot", async () => {
  root.render(<Board />);
  await choose("Pen");

  await userEvent.click(await drawingSurface());

  await expect.poll(() => container.querySelector("svg polyline")).toBeTruthy();
});

test("only the selected drawing shows handles, until Escape clears the selection", async () => {
  await startSelecting([arrow, hold]);
  await shapeOf('line[stroke="transparent"]');
  expect(handles()).toHaveLength(0);

  await selectArrow();
  await expect.poll(handles).toHaveLength(2);

  await page.getByText("Hold").click();
  await expect.poll(handles).toHaveLength(1);

  await userEvent.keyboard("{Escape}");
  await expect.poll(handles).toHaveLength(0);
});

test("dragging an arrow moves it without resizing it, and undo puts it back", async () => {
  const { moveTo } = await startSelecting([arrow]);
  const line = await shapeOf("line[marker-end]");
  const start = boxOf(line);
  await selectArrow();

  await moveTo(await shapeOf('line[stroke="transparent"]'), { x: 220, y: 200 });
  await expect.poll(() => boxOf(line).x).toBeGreaterThan(start.x + 20);
  expect(boxOf(line).width).toBeCloseTo(start.width, 0);

  await choose("Undo Drawing");
  await expect.poll(() => boxOf(line).x).toBeCloseTo(start.x, 0);
});

test("dragging one end of an arrow leaves its other end in place", async () => {
  const { moveTo } = await startSelecting([arrow]);
  const line = await shapeOf("line[marker-end]");
  const endsOf = () => ({
    from: [line.getAttribute("x1"), line.getAttribute("y1")],
    to: [line.getAttribute("x2"), line.getAttribute("y2")],
  });
  const start = endsOf();
  await selectArrow();

  await moveTo(await shapeOf('[data-handle="from"]'), { x: 85, y: 180 });
  await expect.poll(() => endsOf().from).not.toEqual(start.from);
  expect(endsOf().to).toEqual(start.to);

  const { from } = endsOf();
  await moveTo(await shapeOf('[data-handle="to"]'), { x: 260, y: 210 });
  await expect.poll(() => endsOf().to).not.toEqual(start.to);
  expect(endsOf().from).toEqual(from);
});

test("an arrow's handles stay the same size when the Radar is zoomed", async () => {
  await startSelecting([arrow]);
  const line = await shapeOf("line[marker-end]");
  const { width } = boxOf(line);
  await selectArrow();
  const handle = await shapeOf('[data-handle="to"]');
  expect(boxOf(handle).width).toBeCloseTo(44, 0);

  await choose("Zoom in");
  await expect.poll(() => boxOf(line).width).toBeGreaterThan(width + 10);
  await expect.poll(() => boxOf(handle).width).toBeCloseTo(44, 0);
});

test("dragging text moves it, and undo puts it back", async () => {
  const { moveTo } = await startSelecting([hold]);
  const label = page.getByText("Hold");
  await expect.element(label).toBeVisible();
  const { left } = boxOf(label.element());

  await moveTo(label.element(), { x: 80, y: 215 });
  await expect.poll(() => boxOf(label.element()).left).toBeLessThan(left - 20);

  await choose("Undo Drawing");
  await expect.poll(() => boxOf(label.element()).left).toBeCloseTo(left, 0);
});

test("dragging its handle resizes text, and undo puts it back", async () => {
  const { moveTo } = await startSelecting([hold]);
  const label = page.getByText("Hold");
  await label.click();
  const { width } = boxOf(label.element());

  await moveTo(await shapeOf('[data-handle="resize"]'), { x: 300, y: 160 });
  await expect.poll(() => boxOf(label.element()).width).toBeGreaterThan(width + 5);

  await choose("Undo Drawing");
  await expect.poll(() => boxOf(label.element()).width).toBeCloseTo(width, 0);
});

test("double-clicking text while selecting edits it", async () => {
  await startSelecting([hold]);

  await page.getByText("Hold").dblClick();
  await expect.element(radarText).toHaveFocus();
  await radarText.fill("Wait");
  await userEvent.keyboard("{Enter}");

  await expect.element(radarText).not.toBeInTheDocument();
  await expect.element(page.getByText("Wait", { exact: true })).toBeVisible();
});

test("the drawing tools sit at the top of the Radar, clear of the zoom buttons", async () => {
  await startTyping();
  const toolbar = boxOf(page.getByRole("group", { name: "Drawing tools" }).element());
  const radar = boxOf(await shapeOf(".leaflet-container"));
  const zoom = boxOf(page.getByRole("button", { name: "Zoom in" }).element());

  expect(toolbar.left + toolbar.width / 2).toBeCloseTo(radar.left + radar.width / 2, 0);
  expect(toolbar.top).toBeGreaterThan(radar.top);
  expect(toolbar.top).toBeLessThan(radar.top + 64);
  expect(toolbar.right).toBeLessThan(zoom.left);
});

test("text stays exactly where it was typed", async () => {
  await startTyping();
  await expect.element(radarText).not.toBeInTheDocument();

  await userEvent.click(await drawingSurface());
  await expect.element(radarText).toHaveFocus();
  await userEvent.keyboard("Wait here");
  const typed = boxOf(radarText.element());
  await userEvent.keyboard("{Enter}");

  await expect.element(radarText).not.toBeInTheDocument();
  const saved = boxOf(page.getByText("Wait here").element());
  expect(saved.x).toBeCloseTo(typed.x, 0);
  expect(saved.y).toBeCloseTo(typed.y, 0);
  expect(saved.width).toBeCloseTo(typed.width, 0);
});

test("clicking text with the Text tool edits it, and Escape keeps the old text", async () => {
  await startTyping([hold]);

  await page.getByText("Hold").click();
  await expect.element(radarText).toHaveTextContent("Hold");
  await radarText.fill("Cancel this");
  await userEvent.keyboard("{Escape}");

  await expect.element(radarText).not.toBeInTheDocument();
  await expect.element(page.getByText("Hold")).toBeVisible();
});

test("choosing another tool saves the text being typed, and undo brings the old text back", async () => {
  await startTyping([hold]);
  await page.getByText("Hold").click();
  await radarText.fill("Wait");

  await choose("Pan");
  await expect.element(page.getByText("Wait")).toBeVisible();

  await choose("Undo Drawing");
  await expect.element(page.getByText("Hold")).toBeVisible();
});

test("undo removes a new drawing and redo brings it back", async () => {
  await startTyping();
  await userEvent.click(await drawingSurface());
  await userEvent.keyboard("Hold{Enter}");
  const label = page.getByText("Hold");
  await expect.element(label).toBeVisible();

  await choose("Undo Drawing");
  await expect.element(label).not.toBeInTheDocument();

  await choose("Redo Drawing");
  await expect.element(label).toBeVisible();
});

test("a drawing shows only on the Radar it was drawn on", async () => {
  root.render(<Board initialDrawings={[hold]} />);
  const label = page.getByText("Hold");
  await expect.element(label, { timeout: 10_000 }).toBeVisible();

  await choose("Show the Radar below");
  await expect.element(label).not.toBeInTheDocument();

  await choose("Show the Radar above");
  await expect.element(label).toBeVisible();
});

test("selecting one of two identical drawings shows handles only on that one", async () => {
  await startSelecting([arrow, { ...arrow }]);
  const shafts = () => container.querySelectorAll('line[stroke="transparent"]');
  await expect.poll(shafts, { timeout: 10_000 }).toHaveLength(2);

  await userEvent.click(shafts().item(1));
  await expect.poll(handles).toHaveLength(2);
});

test("a Pen line that reaches its limit says so until a new line starts", async () => {
  root.render(<Board />);
  await choose("Pen");
  const surface = await drawingSurface();
  const { left, top } = boxOf(surface);
  const send = (type: string, offset: number) =>
    surface.dispatchEvent(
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

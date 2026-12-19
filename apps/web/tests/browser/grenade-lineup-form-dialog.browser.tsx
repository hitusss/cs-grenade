import type { GrenadeLineupDraft } from "@cs-grenade/contracts/grenade-lineups";
import type { LandingSpot } from "@cs-grenade/sync";
import type { Mutation } from "@/features/sync/mutation";

import { Effect } from "effect";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { RadarId } from "@cs-grenade/contracts/maps";
import { MediaId } from "@cs-grenade/contracts/media";

import { defaultFilter } from "@/features/grenade-lineups/grenade-lineup-filter";
import {
  emptyGrenadeLineupFields,
  saveGrenadeLineup,
  type GrenadeLineupFields,
} from "@/features/grenade-lineups/grenade-lineup-form";
import { GrenadeLineupFormDialog } from "@/features/grenade-lineups/grenade-lineup-form-dialog";
import { picked } from "@/features/media/media-choice";
import { uploadMedia } from "@/features/media/upload-media";
import { runtime } from "@/lib/api";

import "@/styles.css";

vi.mock("@/features/media/convert-to-webp", async (original) => ({
  ...(await original<typeof import("@/features/media/convert-to-webp")>()),
  convertToWebp: (file: File) =>
    Effect.tryPromise(async () => new Uint8Array(await file.arrayBuffer())),
}));

vi.mock("@/features/media/upload-media", async (original) => ({
  ...(await original<typeof import("@/features/media/upload-media")>()),
  uploadMedia: vi.fn((_kind: string, bytes: Uint8Array) =>
    Effect.succeed(`00000000-0000-4000-8000-${String(bytes.byteLength).padStart(12, "0")}`),
  ),
}));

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

const window: LandingSpot = {
  id: "window",
  radarId: "upper",
  name: "Window",
  x: 0.75,
  y: 0.25,
  createdAt: 0,
  updatedAt: 0,
};

const container = document.body.appendChild(document.createElement("div"));
let root = createRoot(container);
afterEach(() => {
  root.unmount();
  root = createRoot(container);
});

function Harness({
  initial,
  onSave,
}: {
  initial: GrenadeLineupFields;
  onSave: (grenadeLineup: GrenadeLineupDraft) => Mutation;
}) {
  const [open, setOpen] = useState(true);
  return (
    <GrenadeLineupFormDialog
      open={open}
      onOpenChange={setOpen}
      title="Add Grenade Lineup"
      description="Place it."
      submitLabel="Add Grenade Lineup"
      initial={initial}
      radars={radars}
      landingSpots={[window]}
      onSave={onSave}
    />
  );
}

const openForm = (initial = emptyGrenadeLineupFields(defaultFilter)) => {
  const onSave = vi.fn((_grenadeLineup: GrenadeLineupDraft) => Effect.void);
  root.render(<Harness initial={initial} onSave={onSave} />);
  return onSave;
};

test("invalid movement fails before uploading any Grenade Lineup images", async () => {
  vi.mocked(uploadMedia).mockClear();
  const submit = vi.fn(() => Effect.void);
  const fields: GrenadeLineupFields = {
    ...emptyGrenadeLineupFields(defaultFilter),
    name: "Window",
    landingSpot: { ...window, _tag: "Existing" },
    throwPosition: { radarId: RadarId.make("upper"), x: 0.3, y: 0.6 },
    movement: "other",
    otherMovement: " ",
    media: { images: [picked(new Uint8Array(8))], video: null },
  };
  const failure = await runtime.runPromise(Effect.flip(saveGrenadeLineup(fields, submit)));
  expect(failure._tag).toBe("SchemaError");
  expect(uploadMedia).not.toHaveBeenCalled();
  expect(submit).not.toHaveBeenCalled();
});

const radarShown = async () => {
  await expect
    .poll(() => document.querySelector("[role=dialog] img.leaflet-image-layer"), { timeout: 5_000 })
    .not.toBeNull();
  const dialog = page.getByRole("dialog").element();
  await Promise.all(dialog.getAnimations().map((animation) => animation.finished));
  await expect.element(page.getByRole("button", { name: "Fit the Radar" })).toBeEnabled();
};

const clickRadar = async (x: number, y: number) => {
  const map = document.querySelector<HTMLElement>("[role=dialog] .leaflet-container")!;
  const image = map.querySelector("img.leaflet-image-layer")!.getBoundingClientRect();
  const box = map.getBoundingClientRect();
  await page.elementLocator(map).click({
    position: {
      x: image.left - box.left + image.width * x,
      y: image.top - box.top + image.height * y,
    },
  });
};

const addImage = (size: number) =>
  page
    .getByLabelText("Image files")
    .upload(new File([new Uint8Array(size)], "aim.png", { type: "image/png" }));

test("asks for what's missing before saving", async () => {
  const onSave = openForm();
  await page.getByRole("button", { name: "Add Grenade Lineup" }).click();
  await expect.element(page.getByText("Place the Landing Spot on the Radar.")).toBeVisible();
  await expect.element(page.getByText("Place the Throw Position on the Radar.")).toBeVisible();
  await expect.element(page.getByText("Enter a name.")).toBeVisible();
  await expect.element(page.getByText("Add at least one image or a video.")).toBeVisible();
  expect(onSave).not.toHaveBeenCalled();
});

test("adds a Landing Spot and a Throw Position where the Radar is clicked", async () => {
  const onSave = openForm();
  const throwPositionStep = page.getByRole("button", { name: "2. Throw Position" });
  await expect.element(throwPositionStep).toBeDisabled();
  await radarShown();
  await clickRadar(0.5, 0.5);
  await expect.element(throwPositionStep).toBeEnabled();
  await expect.element(throwPositionStep).toHaveAttribute("aria-pressed", "true");
  await page.getByLabelText("Landing Spot name").fill("Mid");
  await clickRadar(0.2, 0.8);
  await page.getByLabelText("Name", { exact: true }).fill("Mid from T spawn");
  await page.getByRole("button", { name: "Flash" }).click();
  await page.getByRole("button", { name: "Left + Right" }).click();
  await page.getByLabelText("Air time in seconds (optional)").fill("1,5");
  await addImage(3);
  await addImage(7);
  await expect.element(page.getByRole("listitem", { name: "Image 2" })).toBeVisible();
  await page.getByRole("button", { name: "Move image 2 earlier" }).click();
  await expect.element(page.getByRole("tab", { name: "Images (2)" })).toBeVisible();
  await page.getByRole("tab", { name: "Video" }).click();
  await expect.element(page.getByRole("button", { name: "Choose video" })).toBeVisible();
  await page.getByRole("tab", { name: /^Images/ }).click();
  await expect.element(page.getByRole("listitem", { name: "Image 2" })).toBeVisible();

  await page.getByRole("button", { name: "Add Grenade Lineup" }).click();
  await expect.poll(() => onSave.mock.calls.length).toBe(1);
  const saved = onSave.mock.calls[0]![0];
  expect(saved).toMatchObject({
    landingSpot: { _tag: "New", radarId: "upper", name: "Mid" },
    name: "Mid from T spawn",
    grenade: "flash",
    side: "any",
    mouseButton: "both",
    jumpThrow: false,
    movement: "standing",
    otherMovement: null,
    airTime: 1.5,
    description: null,
    media: {
      imageMediaIds: [
        "00000000-0000-4000-8000-000000000007",
        "00000000-0000-4000-8000-000000000003",
      ],
      videoMediaId: null,
    },
  });
  const landingSpot = saved.landingSpot as { x: number; y: number };
  expect(landingSpot.x).toBeCloseTo(0.5, 1);
  expect(landingSpot.y).toBeCloseTo(0.5, 1);
  expect(saved.throwPosition.radarId).toBe("upper");
  expect(saved.throwPosition.x).toBeCloseTo(0.2, 1);
  expect(saved.throwPosition.y).toBeCloseTo(0.8, 1);
});

test("throws to a Landing Spot already on the Map, from another floor too", async () => {
  const onSave = openForm();
  await radarShown();
  await page.getByRole("button", { name: "Window" }).click();
  await expect
    .element(page.getByRole("button", { name: "2. Throw Position" }))
    .toHaveAttribute("aria-pressed", "true");
  await expect.element(page.getByText("Lands on Window.")).toBeVisible();
  await expect.element(page.getByLabelText("Landing Spot name")).not.toBeInTheDocument();

  await page.getByRole("button", { name: "Show the Radar below" }).click();
  await radarShown();
  await expect.element(page.getByRole("img", { name: "Window, on Upper" })).toBeVisible();
  await clickRadar(0.4, 0.6);
  await page.getByLabelText("Name", { exact: true }).fill("Window from top mid");
  await addImage(4);
  await page.getByRole("button", { name: "Add Grenade Lineup" }).click();
  await expect.poll(() => onSave.mock.calls.length).toBe(1);
  const saved = onSave.mock.calls[0]![0];
  expect(saved.landingSpot).toEqual({ _tag: "Existing", id: "window" });
  expect(saved.throwPosition.radarId).toBe("lower");
});

test("can return to Throw Position when editing with a Landing Spot already selected", async () => {
  openForm({
    ...emptyGrenadeLineupFields(defaultFilter),
    landingSpot: { ...window, _tag: "Existing" },
    throwPosition: { radarId: RadarId.make("upper"), x: 0.2, y: 0.8 },
  });
  const throwPositionStep = page.getByRole("button", { name: "2. Throw Position" });
  await expect.element(throwPositionStep).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "1. Landing Spot" }).click();
  await throwPositionStep.click();
  await expect.element(throwPositionStep).toHaveAttribute("aria-pressed", "true");
});

test("describes a movement the options don't cover in the Member's own words", async () => {
  const onSave = openForm({
    ...emptyGrenadeLineupFields(defaultFilter),
    landingSpot: { _tag: "Existing" as const, ...window },
    throwPosition: { radarId: RadarId.make("upper"), x: 0.2, y: 0.8 },
    name: "Window crouch-jump",
    media: {
      images: [{ _tag: "Stored", mediaId: MediaId.make("00000000-0000-4000-8000-000000000001") }],
      video: null,
    },
  });
  const describe = page.getByLabelText("Describe the movement");
  await expect.element(describe).not.toBeInTheDocument();
  await page.getByRole("button", { name: "Other" }).click();
  await expect.element(describe).toHaveFocus();

  await page.getByRole("button", { name: "Add Grenade Lineup" }).click();
  await expect.element(page.getByText("Describe the movement.")).toBeVisible();
  expect(onSave).not.toHaveBeenCalled();

  await describe.fill("  Crouch-jumping ");
  await page.getByRole("button", { name: "Add Grenade Lineup" }).click();
  await expect.poll(() => onSave.mock.calls.length).toBe(1);
  expect(onSave.mock.calls[0]![0]).toMatchObject({
    movement: "other",
    otherMovement: "Crouch-jumping",
  });
});

import type { LandingSpot } from "@cs-grenade/sync";
import type { Mutation } from "@/features/sync/mutation";

import { assert, it } from "@effect/vitest";
import { Array, Effect, Option, Schema } from "effect";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import {
  LandingSpotChoice,
  LandingSpotId,
  maxGrenadeLineupImages,
  type GrenadeLineupDraft,
} from "@cs-grenade/contracts/grenade-lineups";
import { RadarId } from "@cs-grenade/contracts/maps";
import { MediaId } from "@cs-grenade/contracts/media";

import { defaultFilter } from "@/features/grenade-lineups/grenade-lineup-filter";
import {
  LandingSpotField,
  emptyGrenadeLineupFields,
  type GrenadeLineupFields,
} from "@/features/grenade-lineups/grenade-lineup-form";
import { GrenadeLineupFormDialog } from "@/features/grenade-lineups/grenade-lineup-form-dialog";
import { saveGrenadeLineup } from "@/features/grenade-lineups/save-grenade-lineup";
import { MediaChoice, picked } from "@/features/media/media-choice";
import { upload, uploadLayer, uploaded } from "./upload";

import "@/styles.css";

vi.mock("@/features/media/convert-to-webp", async (original) => ({
  ...(await original<typeof import("@/features/media/convert-to-webp")>()),
  convertToWebp: (file: File) =>
    Effect.tryPromise(async () => new Uint8Array(await file.arrayBuffer())),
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
      conflict={Option.none()}
      onSave={onSave}
    />
  );
}

const openForm = (initial = emptyGrenadeLineupFields(defaultFilter)) => {
  const onSave = vi.fn((_grenadeLineup: GrenadeLineupDraft) => Effect.void);
  root.render(<Harness initial={initial} onSave={onSave} />);

  return onSave;
};

it.effect("invalid movement fails before uploading any Grenade Lineup images", () =>
  Effect.gen(function* () {
    const submit = vi.fn(() => Effect.void);
    const fields: GrenadeLineupFields = {
      ...emptyGrenadeLineupFields(defaultFilter),
      name: "Window",
      landingSpot: Option.some(LandingSpotField.cases.Existing.make(window)),
      throwPosition: Option.some({ radarId: RadarId.make("upper"), x: 0.3, y: 0.6 }),
      movement: "other",
      otherMovement: " ",
      media: { images: [picked(new Uint8Array(8))], video: Option.none() },
    };

    const failure = yield* Effect.flip(saveGrenadeLineup(fields, submit));

    assert.isTrue(Schema.isSchemaError(failure));
    assert.isEmpty(upload.mock.calls);
    assert.isEmpty(submit.mock.calls);
  }).pipe(Effect.provide(uploadLayer)),
);

const radarShown = async () => {
  await expect
    .poll(() => document.querySelector("[role=dialog] img.leaflet-image-layer"), { timeout: 5_000 })
    .not.toBeNull();

  const dialog = page.getByRole("dialog").element();
  await Promise.all(Array.map(dialog.getAnimations(), (animation) => animation.finished));
  await expect.element(page.getByRole("button", { name: "Fit the Radar" })).toBeEnabled();
};

const clickRadar = async ({ x, y }: { readonly x: number; readonly y: number }) => {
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

test("an oversized selection explains how to replace an image with a skipped file", async () => {
  openForm();
  const files = globalThis.Array.from(
    { length: maxGrenadeLineupImages + 1 },
    (_, index) => new File([new Uint8Array(index + 1)], `aim-${index}.png`, { type: "image/png" }),
  );
  await page.getByLabelText("Image files").upload(files);
  await expect
    .element(page.getByRole("alert"))
    .toHaveTextContent(
      `Could not add all images because the limit is ${maxGrenadeLineupImages}. Files skipped: 1. Remove an image and select a skipped file again.`,
    );
  await expect
    .element(page.getByRole("tab", { name: `Images (${maxGrenadeLineupImages})` }))
    .toBeVisible();
  await page.getByRole("button", { name: "Remove image 1" }).click();
  await addImage(maxGrenadeLineupImages + 1);
  await expect.element(page.getByRole("alert")).not.toBeInTheDocument();
  await expect
    .element(page.getByRole("tab", { name: `Images (${maxGrenadeLineupImages})` }))
    .toBeVisible();
});

test("asks for what's missing before saving", async () => {
  const onSave = openForm();
  await page.getByRole("button", { name: "Add Grenade Lineup" }).click();
  await expect
    .element(page.getByText("The Landing Spot is missing. Place it on the Radar."))
    .toBeVisible();
  await expect
    .element(page.getByText("The Throw Position is missing. Place it on the Radar."))
    .toBeVisible();
  await expect
    .element(page.getByText("The Grenade Lineup name is missing. Enter a name."))
    .toBeVisible();
  await expect
    .element(page.getByText("The Grenade Lineup has no image or video. Add at least one."))
    .toBeVisible();
  expect(onSave).not.toHaveBeenCalled();
});

test("adds a Landing Spot and a Throw Position where the Radar is clicked", async () => {
  const onSave = openForm();

  const throwPositionStep = page.getByRole("button", { name: "2. Throw Position" });
  await expect.element(throwPositionStep).toBeDisabled();
  await radarShown();

  await clickRadar({ x: 0.5, y: 0.5 });
  await expect.element(throwPositionStep).toBeEnabled();
  await expect.element(throwPositionStep).toHaveAttribute("aria-pressed", "true");
  await page.getByLabelText("Landing Spot name").fill("Mid");

  await clickRadar({ x: 0.2, y: 0.8 });

  await page.getByLabelText("Name", { exact: true }).fill("Mid from T spawn");
  await page.getByRole("button", { name: "Flash" }).click();
  await page.getByRole("button", { name: "Left + Right" }).click();
  await page.getByLabelText("Air time in seconds (optional)").fill("1,5");

  upload.mockResolvedValueOnce(uploaded(7)).mockResolvedValueOnce(uploaded(3));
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
  expect(Array.map(upload.mock.calls, ([, init]) => init?.body)).toEqual([
    new Uint8Array(7),
    new Uint8Array(3),
  ]);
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

  const { landingSpot } = saved;
  if (!LandingSpotChoice.guards.New(landingSpot)) {
    return assert.fail("Expected a new Landing Spot");
  }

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

  await clickRadar({ x: 0.4, y: 0.6 });

  await page.getByLabelText("Name", { exact: true }).fill("Window from top mid");

  upload.mockResolvedValueOnce(uploaded(4));
  await addImage(4);
  await page.getByRole("button", { name: "Add Grenade Lineup" }).click();
  await expect.poll(() => onSave.mock.calls.length).toBe(1);

  const saved = onSave.mock.calls[0]![0];
  expect(saved.landingSpot).toEqual(
    LandingSpotChoice.cases.Existing.make({ id: LandingSpotId.make("window") }),
  );
  expect(saved.throwPosition.radarId).toBe("lower");
});

test("can return to Throw Position when editing with a Landing Spot already selected", async () => {
  openForm({
    ...emptyGrenadeLineupFields(defaultFilter),
    landingSpot: Option.some(LandingSpotField.cases.Existing.make(window)),
    throwPosition: Option.some({ radarId: RadarId.make("upper"), x: 0.2, y: 0.8 }),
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
    landingSpot: Option.some(LandingSpotField.cases.Existing.make(window)),
    throwPosition: Option.some({ radarId: RadarId.make("upper"), x: 0.2, y: 0.8 }),
    name: "Window crouch-jump",
    media: {
      images: [
        MediaChoice.cases.Stored.make({
          mediaId: MediaId.make("00000000-0000-4000-8000-000000000001"),
        }),
      ],
      video: Option.none(),
    },
  });

  const describe = page.getByLabelText("Describe the movement");
  await expect.element(describe).not.toBeInTheDocument();
  await page.getByRole("button", { name: "Other" }).click();
  await expect.element(describe).toHaveFocus();

  await page.getByRole("button", { name: "Add Grenade Lineup" }).click();
  await expect
    .element(page.getByText("The movement description is missing. Describe the movement."))
    .toBeVisible();
  expect(onSave).not.toHaveBeenCalled();

  await describe.fill("  Crouch-jumping ");
  await page.getByRole("button", { name: "Add Grenade Lineup" }).click();
  await expect.poll(() => onSave.mock.calls.length).toBe(1);
  expect(onSave.mock.calls[0]![0]).toMatchObject({
    movement: "other",
    otherMovement: "Crouch-jumping",
  });
});

import * as Effect from "effect/Effect";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { emptyMapFields, type MapFields } from "@/features/maps/map-form";
import { MapFormDialog, type SavedMap } from "@/features/maps/map-form-dialog";

import "@/styles.css";

/** Conversions finish only when the test says so, in the order they started. */
const conversions: Array<(bytes: Uint8Array) => void> = [];

vi.mock("@/features/media/convert-to-webp", async (original) => ({
  ...(await original<typeof import("@/features/media/convert-to-webp")>()),
  convertToWebp: () =>
    Effect.promise(() => new Promise<Uint8Array>((resolve) => conversions.push(resolve))),
}));

vi.mock("@/features/media/upload-media", async (original) => ({
  ...(await original<typeof import("@/features/media/upload-media")>()),
  // Each upload's id says which bytes it got, so a test can tell which image was saved.
  uploadMedia: (_kind: string, bytes: Uint8Array) =>
    Effect.succeed(`00000000-0000-4000-8000-${String(bytes.byteLength).padStart(12, "0")}`),
}));

const container = document.body.appendChild(document.createElement("div"));
const root = createRoot(container);
afterEach(() => root.render(null));
beforeEach(() => {
  conversions.length = 0;
});

const stored = (n: number) => ({
  _tag: "Stored" as const,
  mediaId: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
});

/** A Map whose logo was 1 byte and whose Radars were 2 and 3 bytes. */
const savedMap = (): MapFields => ({
  name: "Nuke",
  logo: stored(1),
  radars: [
    { id: "upper", name: "Upper", image: stored(2) },
    { id: "lower", name: "Lower", image: stored(3) },
  ],
});

const openDialog = async (initial: () => MapFields, onSave = vi.fn(async () => undefined)) => {
  root.render(
    <MapFormDialog
      title="Edit Nuke"
      description="Change it."
      submitLabel="Save changes"
      trigger={<button type="button">Edit Map</button>}
      initial={initial}
      onSave={onSave}
    />,
  );
  await page.getByRole("button", { name: "Edit Map" }).click();
  return onSave;
};

const pickImage = (label: string) =>
  page.getByLabelText(label).upload(new File(["image"], "radar.png", { type: "image/png" }));

const conversionStarted = () => expect.poll(() => conversions.length).toBeGreaterThan(0);

test("saving waits for an image that's still converting, instead of saving the one it replaces", async () => {
  const onSave = await openDialog(savedMap);
  await pickImage("Radar 1 image");
  await conversionStarted();

  const save = page.getByRole("button", { name: "Converting images…" });
  await expect.element(save).toBeDisabled();
  // Enter in a text field submits too.
  await page.getByLabelText("Name").fill("Nuke 2");
  page.getByLabelText("Name").element().closest("form")!.requestSubmit();
  expect(onSave).not.toHaveBeenCalled();

  conversions[0]!(new Uint8Array(42));
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect.poll(() => onSave.mock.calls.length).toBe(1);
  const [saved] = onSave.mock.calls[0] as unknown as [SavedMap];
  expect(saved.radars.map((radar) => radar.imageMediaId.slice(-2))).toEqual(["42", "03"]);
});

test("an image finishing after its Radar was removed lands nowhere", async () => {
  const onSave = await openDialog(savedMap);
  await pickImage("Radar 1 image");
  await conversionStarted();
  await page.getByRole("button", { name: "Remove Radar 1" }).click();

  conversions[0]!(new Uint8Array(42));
  const save = page.getByRole("button", { name: "Save changes" });
  await expect.element(save).toBeEnabled();
  await save.click();
  await expect.poll(() => onSave.mock.calls.length).toBe(1);
  const [saved] = onSave.mock.calls[0] as unknown as [SavedMap];
  expect(saved.radars).toEqual([{ id: "lower", name: "Lower", imageMediaId: stored(3).mediaId }]);
});

test("previews of picked images are released when replaced, removed or the dialog closes", async () => {
  const created: Array<string> = [];
  const revoked = new Set<string>();
  const createObjectURL = vi.spyOn(URL, "createObjectURL").mockImplementation((blob) => {
    const url = `blob:test/${created.length}`;
    created.push(url);
    void blob;
    return url;
  });
  const revokeObjectURL = vi
    .spyOn(URL, "revokeObjectURL")
    .mockImplementation((url) => void revoked.add(url));
  try {
    await openDialog(emptyMapFields);
    await page.getByRole("button", { name: "Add Radar" }).click();
    const pickAndConvert = async (label: string) => {
      const started = conversions.length;
      await pickImage(label);
      await expect.poll(() => conversions.length).toBe(started + 1);
      conversions[started]!(new Uint8Array(8));
    };

    await pickAndConvert("Logo");
    await pickAndConvert("Radar 1 image");
    await pickAndConvert("Radar 2 image");
    await expect.poll(() => created.length).toBe(3);
    expect(revoked.size).toBe(0);

    await pickAndConvert("Logo");
    await expect.poll(() => revoked.has(created[0]!)).toBe(true);

    await page.getByRole("button", { name: "Remove Radar 2" }).click();
    await expect.poll(() => revoked.has(created[2]!)).toBe(true);

    // A conversion finishing after the dialog closes leaves nothing behind either.
    await pickImage("Radar 1 image");
    await expect.poll(() => conversions.length).toBe(5);
    await page.getByRole("button", { name: "Cancel" }).click();
    await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
    conversions[4]!(new Uint8Array(8));
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(new Set(created)).toEqual(revoked);
  } finally {
    createObjectURL.mockRestore();
    revokeObjectURL.mockRestore();
  }
});

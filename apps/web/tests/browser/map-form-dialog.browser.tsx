import { Deferred, Effect } from "effect";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { MediaId } from "@cs-grenade/contracts/media";

import { emptyMapFields, saveMap, type MapFields, type SavedMap } from "@/features/maps/map-form";
import { MapFormDialog } from "@/features/maps/map-form-dialog";
import { picked } from "@/features/media/media-choice";
import { uploadMedia } from "@/features/media/upload-media";
import { MutationServerError, type Mutation } from "@/features/sync/mutation";
import { runtime } from "@/lib/api";

import "@/styles.css";

const conversions: Array<(bytes: Uint8Array) => void> = [];

vi.mock("@/features/media/convert-to-webp", async (original) => ({
  ...(await original<typeof import("@/features/media/convert-to-webp")>()),
  convertToWebp: () =>
    Effect.promise(() => new Promise<Uint8Array>((resolve) => conversions.push(resolve))),
}));

vi.mock("@/features/media/upload-media", async (original) => ({
  ...(await original<typeof import("@/features/media/upload-media")>()),
  uploadMedia: vi.fn((_kind: string, bytes: Uint8Array) =>
    Effect.succeed(`00000000-0000-4000-8000-${String(bytes.byteLength).padStart(12, "0")}`),
  ),
}));

const container = document.body.appendChild(document.createElement("div"));
let root = createRoot(container);
afterEach(() => {
  root.unmount();
  root = createRoot(container);
});
beforeEach(() => {
  conversions.length = 0;
});

const stored = (n: number) => ({
  _tag: "Stored" as const,
  mediaId: MediaId.make(`00000000-0000-4000-8000-${String(n).padStart(12, "0")}`),
});

const savedMap = (): MapFields => ({
  name: "Nuke",
  logo: stored(1),
  radars: [
    { id: "upper", name: "Upper", image: stored(2) },
    { id: "lower", name: "Lower", image: stored(3) },
  ],
});

const openDialog = async (
  initial: () => MapFields,
  onSave = vi.fn((_map: SavedMap): Mutation => Effect.void),
) => {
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

test("a missing Radar image fails before uploading the logo", async () => {
  vi.mocked(uploadMedia).mockClear();
  const submit = vi.fn(() => Effect.void);
  const fields = { ...emptyMapFields(), name: "Nuke", logo: picked(new Uint8Array(8)) };
  const failure = await runtime.runPromise(Effect.flip(saveMap(fields, submit)));
  expect(failure._tag).toBe("SchemaError");
  expect(uploadMedia).not.toHaveBeenCalled();
  expect(submit).not.toHaveBeenCalled();
});

test("closing during upload interrupts it before the Map is submitted", async () => {
  const started = Deferred.makeUnsafe<void>();
  const upload = Deferred.makeUnsafe<MediaId>();
  const interrupted = vi.fn();
  vi.mocked(uploadMedia).mockReturnValueOnce(
    Deferred.succeed(started, undefined).pipe(
      Effect.andThen(Deferred.await(upload)),
      Effect.onInterrupt(() => Effect.sync(interrupted)),
    ),
  );
  const submit = await openDialog(() => ({ ...savedMap(), logo: picked(new Uint8Array(8)) }));
  await page.getByRole("button", { name: "Save changes" }).click();
  await Effect.runPromise(Deferred.await(started));
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect.poll(() => interrupted.mock.calls.length).toBe(1);
  await Effect.runPromise(Deferred.succeed(upload, stored(4).mediaId));
  await page.getByRole("button", { name: "Edit Map" }).click();
  await expect.element(page.getByRole("button", { name: "Save changes" })).toBeEnabled();
  expect(submit).not.toHaveBeenCalled();
});

test("confirmation of an already submitted Map does not navigate or close a reopened dialog", async () => {
  const confirmation = Deferred.makeUnsafe<void>();
  const navigate = vi.fn();
  const submit = await openDialog(savedMap);
  submit.mockReturnValueOnce(
    Deferred.await(confirmation).pipe(Effect.tap(() => Effect.sync(navigate))),
  );
  const save = page.getByRole("button", { name: "Save changes" });
  await save.click();
  await expect.poll(() => submit.mock.calls.length).toBe(1);
  await page.getByRole("button", { name: "Cancel" }).click();
  await page.getByRole("button", { name: "Edit Map" }).click();
  await Effect.runPromise(Deferred.succeed(confirmation, undefined));
  await page.getByLabelText("Name").fill("Nuke 2");
  await expect.element(save).toBeEnabled();
  expect(navigate).not.toHaveBeenCalled();
  await save.click();
  await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
  expect(submit).toHaveBeenCalledTimes(2);
});

test("server refusal leaves the Map dialog open for correction", async () => {
  const submit = await openDialog(savedMap);
  submit.mockReturnValueOnce(
    Effect.fail(new MutationServerError({ message: "Name taken", cause: null })),
  );
  const save = page.getByRole("button", { name: "Save changes" });
  await save.click();
  await expect.element(page.getByText("Name taken")).toBeVisible();
  await save.click();
  await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
});

const pickImage = (label: string) =>
  page.getByLabelText(label).upload(new File(["image"], "radar.png", { type: "image/png" }));

const conversionStarted = () => expect.poll(() => conversions.length).toBeGreaterThan(0);

test("saving waits for an image that's still converting, instead of saving the one it replaces", async () => {
  const onSave = await openDialog(savedMap);
  await pickImage("Radar 1 image");
  await conversionStarted();

  const save = page.getByRole("button", { name: "Converting images…" });
  await expect.element(save).toBeDisabled();
  await page.getByLabelText("Name").fill("Nuke 2");
  page.getByLabelText("Name").element().closest("form")!.requestSubmit();
  expect(onSave).not.toHaveBeenCalled();

  conversions[0]!(new Uint8Array(42));
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect.poll(() => onSave.mock.calls.length).toBe(1);
  const saved = onSave.mock.calls[0]?.[0];
  expect(saved?.radars.map((radar) => radar.imageMediaId.slice(-2))).toEqual(["42", "03"]);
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
  const saved = onSave.mock.calls[0]?.[0];
  expect(saved?.radars).toEqual([{ id: "lower", name: "Lower", imageMediaId: stored(3).mediaId }]);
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

    await pickImage("Radar 1 image");
    await expect.poll(() => conversions.length).toBe(5);
    await page.getByRole("button", { name: "Cancel" }).click();
    await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
    conversions[4]!(new Uint8Array(8));
    await expect.poll(() => new Set(revoked)).toEqual(new Set(created));
  } finally {
    createObjectURL.mockRestore();
    revokeObjectURL.mockRestore();
  }
});

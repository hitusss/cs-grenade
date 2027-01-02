import type { MapDraft } from "@cs-grenade/contracts/maps";
import type { MapFields } from "@/features/maps/map-form";
import type { Mutation } from "@/features/sync/mutation";

import { assert, it } from "@effect/vitest";
import { Array, Deferred, Effect, Option, Schema } from "effect";
import { useState } from "react";
import { beforeEach, expect, test, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { BrowserEvent } from "@cs-grenade/contracts/observability";
import { Rejection } from "@cs-grenade/sync";

import { emptyMapFields } from "@/features/maps/map-form";
import { MapFormDialog } from "@/features/maps/map-form-dialog";
import { saveMap } from "@/features/maps/save-map";
import { MediaChoice, picked } from "@/features/media/media-choice";
import { recordBrowserEvent } from "@/features/observability/browser";
import { MutationServerError } from "@/features/sync/mutation";
import { goTo, InRouter, routerPath } from "./in-router";
import { mediaId } from "./media-id";
import { createTestRoot } from "./test-root";
import { upload, uploadLayer, uploaded } from "./upload";

import "@/styles.css";

const conversions: ((bytes: Uint8Array) => void)[] = [];

vi.mock("@/features/media/convert-to-webp", async (original) => ({
  ...(await original<typeof import("@/features/media/convert-to-webp")>()),
  convertToWebp: () =>
    Effect.promise(() => new Promise<Uint8Array>((resolve) => conversions.push(resolve))),
}));

vi.mock("@/features/observability/browser", async (original) => ({
  ...(await original<typeof import("@/features/observability/browser")>()),
  recordBrowserEvent: vi.fn(),
}));

const root = createTestRoot();

beforeEach(() => {
  conversions.length = 0;
});

const stored = (n: number) => Option.some(MediaChoice.cases.Stored.make({ mediaId: mediaId(n) }));

const savedMap = (): MapFields => ({
  name: "Nuke",
  logo: stored(1),
  radars: [
    { id: "upper", name: "Upper", image: stored(2) },
    { id: "lower", name: "Lower", image: stored(3) },
  ],
});

function Harness({
  initial,
  onSave,
}: {
  initial: () => MapFields;
  onSave: (map: MapDraft) => Mutation;
}) {
  const [fields, setFields] = useState<MapFields>();

  return (
    <>
      <button type="button" onClick={() => setFields(initial())}>
        Edit Map
      </button>
      {fields && (
        <MapFormDialog
          title="Edit Nuke"
          description="Change it."
          submitLabel="Save changes"
          initial={fields}
          onClose={() => setFields(undefined)}
          onSave={onSave}
        />
      )}
    </>
  );
}

const openDialog = async (
  initial: () => MapFields,
  onSave = vi.fn((_map: MapDraft): Mutation => Effect.void),
) => {
  root.render(
    <InRouter>
      <Harness initial={initial} onSave={onSave} />
    </InRouter>,
  );
  await page.getByRole("button", { name: "Edit Map" }).click();

  return onSave;
};

it.effect("a missing Radar image fails before uploading the logo", () =>
  Effect.gen(function* () {
    const submit = vi.fn(() => Effect.void);
    const fields = {
      ...emptyMapFields(),
      name: "Nuke",
      logo: Option.some(picked(new Uint8Array(8))),
    };

    const failure = yield* Effect.flip(saveMap(fields, submit));

    assert.isTrue(Schema.isSchemaError(failure));
    assert.isEmpty(upload.mock.calls);
    assert.isEmpty(submit.mock.calls);
  }).pipe(Effect.provide(uploadLayer)),
);

test("an upload connection failure explains why the Map was not submitted and allows retry", async () => {
  upload.mockRejectedValueOnce(new TypeError("private address")).mockResolvedValueOnce(uploaded(4));
  const submit = await openDialog(() => ({
    ...savedMap(),
    logo: Option.some(picked(new Uint8Array(8))),
  }));
  const save = page.getByRole("button", { name: "Save changes" });
  await save.click();
  await expect
    .element(page.getByRole("alert"))
    .toHaveTextContent(
      "Could not confirm the upload because the connection failed. Check your connection and try again.",
    );
  expect(submit).not.toHaveBeenCalled();
  await save.click();
  await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
  expect(submit).toHaveBeenCalledTimes(1);
});

test("closing during upload interrupts it before the Map is submitted", async () => {
  let finish: (response: Response) => void = () => {};
  upload.mockReturnValueOnce(
    new Promise<Response>((resolve) => {
      finish = resolve;
    }),
  );

  const submit = await openDialog(() => ({
    ...savedMap(),
    logo: Option.some(picked(new Uint8Array(8))),
  }));
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect.poll(() => upload.mock.calls.length).toBe(1);

  const signal = upload.mock.calls[0]?.[1]?.signal;
  expect(signal?.aborted).toBe(false);

  await page.getByRole("button", { name: "Cancel" }).click();
  await expect.poll(() => signal?.aborted).toBe(true);

  finish(uploaded(4));
  await page.getByRole("button", { name: "Edit Map" }).click();
  await expect.element(page.getByRole("button", { name: "Save changes" })).toBeEnabled();
  expect(submit).not.toHaveBeenCalled();
});

test("confirmation of an already submitted Map does not navigate or close a reopened dialog", async () => {
  const confirmation = Deferred.makeUnsafe<void>();
  const navigate = vi.fn();
  const submit = await openDialog(savedMap);
  submit.mockReturnValueOnce(Effect.tap(Deferred.await(confirmation), () => Effect.sync(navigate)));

  const save = page.getByRole("button", { name: "Save changes" });
  await save.click();
  await expect.poll(() => submit.mock.calls.length).toBe(1);
  await page.getByRole("button", { name: "Cancel" }).click();
  await page.getByRole("button", { name: "Edit Map" }).click();

  Deferred.doneUnsafe(confirmation, Effect.void);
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
    Effect.fail(
      new MutationServerError({
        reason: Option.some(Rejection.cases.MapNameTaken.make({ mapId: "nuke", name: "Nuke" })),
        cause: null,
      }),
    ),
  );

  const save = page.getByRole("button", { name: "Save changes" });
  await save.click();
  await expect
    .element(page.getByText("A Map named Nuke already exists. Choose another name and try again."))
    .toBeVisible();
  await save.click();
  await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
});

test("a save that crashes is reported and sends the Member to check the Map", async () => {
  const submit = await openDialog(savedMap);
  submit.mockReturnValueOnce(Effect.die(new Error("private address")));

  const save = page.getByRole("button", { name: "Save changes" });
  await save.click();
  await expect
    .element(page.getByRole("alert"))
    .toHaveTextContent(
      "An unexpected error interrupted saving. Check whether your changes were saved.",
    );
  expect(recordBrowserEvent).toHaveBeenCalledWith(
    BrowserEvent.cases.mutation.make({ error: "MutationDefect" }),
  );
  await expect.element(save).toBeEnabled();
});

const pickImage = (label: string) =>
  page.getByLabelText(label).upload(new File(["image"], "radar.png", { type: "image/png" }));

const conversionStarted = () => expect.poll(() => Array.isArrayNonEmpty(conversions)).toBe(true);

test("saving waits for an image that's still converting, instead of saving the one it replaces", async () => {
  const onSave = await openDialog(savedMap);
  await pickImage("Radar 1 image");
  await conversionStarted();

  const save = page.getByRole("button", { name: "Converting images…" });
  await expect.element(save).toBeDisabled();
  await page.getByLabelText("Name").fill("Nuke 2");
  page.getByLabelText("Name").element().closest("form")!.requestSubmit();
  expect(onSave).not.toHaveBeenCalled();

  upload.mockResolvedValueOnce(uploaded(42));
  conversions[0]!(new Uint8Array(42));
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect.poll(() => onSave.mock.calls.length).toBe(1);

  const saved = onSave.mock.calls[0]![0];
  expect(upload.mock.calls[0]?.[1]?.body).toEqual(new Uint8Array(42));
  expect(Array.map(saved.radars, (radar) => radar.imageMediaId.slice(-2))).toEqual(["42", "03"]);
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
  expect(saved?.radars).toEqual([{ id: "lower", name: "Lower", imageMediaId: mediaId(3) }]);
});

const discardQuestion = page.getByRole("alertdialog", { name: "Discard changes?" });

test("closing an unchanged Map form doesn't ask about changes", async () => {
  await openDialog(savedMap);
  await page.getByRole("button", { name: "Cancel" }).click();

  await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
  await expect.element(discardQuestion).not.toBeInTheDocument();
});

test("closing a changed Map form asks first, and can be called off", async () => {
  await openDialog(savedMap);
  const name = page.getByLabelText("Name", { exact: true });
  await name.fill("Nuke 2");

  await userEvent.keyboard("{Escape}");
  await discardQuestion.getByRole("button", { name: "Keep editing" }).click();
  await expect.element(discardQuestion).not.toBeInTheDocument();
  await expect.element(name).toHaveValue("Nuke 2");

  await page.getByRole("button", { name: "Close" }).click();
  await discardQuestion.getByRole("button", { name: "Discard changes" }).click();
  await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
});

test("a change that was undone doesn't count as a change", async () => {
  await openDialog(savedMap);
  const name = page.getByLabelText("Name", { exact: true });
  await name.fill("Nuke 2");
  await name.fill("Nuke");
  await page.getByRole("button", { name: "Cancel" }).click();

  await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
});

test("leaving the page with a changed Map form asks first", async () => {
  await openDialog(savedMap);
  const name = page.getByLabelText("Name", { exact: true });
  await name.fill("Nuke 2");
  const startPath = routerPath();

  goTo("/elsewhere");
  await discardQuestion.getByRole("button", { name: "Keep editing" }).click();
  await expect.element(name).toHaveValue("Nuke 2");
  expect(routerPath()).toBe(startPath);

  goTo("/elsewhere");
  await discardQuestion.getByRole("button", { name: "Discard changes" }).click();
  await expect.poll(routerPath).toBe("/elsewhere");
});

test("closing a changed Map form while it saves asks whether to stop saving", async () => {
  const confirmation = Deferred.makeUnsafe<void>();
  const submit = await openDialog(savedMap);
  submit.mockReturnValueOnce(Deferred.await(confirmation));
  await page.getByLabelText("Name", { exact: true }).fill("Nuke 2");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect.poll(() => submit.mock.calls.length).toBe(1);

  await page.getByRole("button", { name: "Cancel" }).click();
  const question = page.getByRole("alertdialog", { name: "Stop saving?" });
  await expect.element(question.getByRole("button", { name: "Keep saving" })).toBeVisible();

  Deferred.doneUnsafe(confirmation, Effect.void);
  await expect.element(question).not.toBeInTheDocument();
  await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
});

test("replacing a Radar image warns that what is placed on it stays where it is", async () => {
  await openDialog(savedMap);
  const warning = page.getByText(
    "Landing Spots, Throw Positions and drawings on this Radar keep their positions. Check that the new image lines up with them.",
  );
  await expect.element(warning).not.toBeInTheDocument();

  await pickImage("Radar 1 image");
  await conversionStarted();
  conversions[0]!(new Uint8Array(42));
  await expect.element(warning).toBeVisible();

  await page.getByRole("button", { name: "Add Radar" }).click();
  await pickImage("Radar 3 image");
  await expect.poll(() => conversions.length).toBe(2);
  conversions[1]!(new Uint8Array(43));
  await expect.element(page.getByRole("button", { name: "Save changes" })).toBeEnabled();
  expect(warning.elements()).toHaveLength(1);
});

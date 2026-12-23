import { Deferred, Effect } from "effect";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { MediaId } from "@cs-grenade/contracts/media";

import { EditMapDialog } from "@/features/maps/edit-map-dialog";

import "@/styles.css";

const mutate = vi.hoisted(() => vi.fn());

vi.mock("@rocicorp/zero/react", () => ({ useZero: () => ({ mutate }) }));

const upper = {
  id: "upper",
  mapId: "nuke",
  name: "Upper",
  imageMediaId: MediaId.make("00000000-0000-4000-8000-000000000002"),
  sortOrder: 0,
  updatedAt: 0,
};
const nuke = {
  id: "nuke",
  name: "Nuke",
  logoMediaId: MediaId.make("00000000-0000-4000-8000-000000000001"),
  version: 1,
  createdAt: 0,
  updatedAt: 0,
  radars: [upper],
};
const changedNuke = {
  ...nuke,
  version: 2,
  radars: [upper, { ...upper, id: "lower", name: "Lower", sortOrder: 1 }],
};

const container = document.body.appendChild(document.createElement("div"));
let root = createRoot(container);

const show = (map: typeof nuke) => flushSync(() => root.render(<EditMapDialog map={map} />));

beforeEach(async () => {
  mutate.mockReset();
  show(nuke);
  await page.getByRole("button", { name: "Edit Map" }).click();
});

afterEach(() => {
  root.unmount();
  root = createRoot(container);
});

const save = page.getByRole("button", { name: "Save changes" });
const alert = page.getByRole("alert");

test("warns as soon as someone else's change arrives, and reopening edits the latest Map", async () => {
  const name = page.getByLabelText("Name", { exact: true });
  await name.fill("My name");
  await expect.element(alert).not.toBeInTheDocument();

  show(changedNuke);
  await expect
    .element(alert)
    .toHaveTextContent(
      "This Map changed after you started editing it. Copy anything you want to keep, then cancel and edit the latest version.",
    );
  await expect.element(name).toHaveValue("My name");
  await expect.element(save).toBeDisabled();

  await page.getByRole("button", { name: "Cancel" }).click();
  await page.getByRole("button", { name: "Edit Map" }).click();
  await expect.element(name).toHaveValue("Nuke");
  await expect.element(page.getByRole("listitem", { name: "Radar 2" })).toBeVisible();
  await expect.element(alert).not.toBeInTheDocument();

  mutate.mockReturnValueOnce({
    client: Promise.resolve({ type: "success" }),
    server: Promise.resolve({ type: "success" }),
  });
  await save.click();
  await expect.poll(() => mutate.mock.calls.length).toBe(1);
  expect(mutate).toHaveBeenCalledWith(
    expect.objectContaining({ args: expect.objectContaining({ expectedVersion: 2 }) }),
  );
});

test("a Member's own save never warns while the server confirms it", async () => {
  const confirmation = Deferred.makeUnsafe<{ type: string }>();
  mutate.mockReturnValueOnce({
    client: Promise.resolve({ type: "success" }),
    server: Effect.runPromise(Deferred.await(confirmation)),
  });

  await save.click();
  await expect.poll(() => mutate.mock.calls.length).toBe(1);
  show({ ...nuke, version: 2 });
  await expect.element(page.getByRole("button", { name: "Saving…" })).toBeVisible();
  await expect.element(alert).not.toBeInTheDocument();

  await Effect.runPromise(Deferred.succeed(confirmation, { type: "success" }));
  await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
});

import type { Permission } from "@cs-grenade/contracts/access";

import { Array } from "effect";
import { assert, expect, test, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { AccessProvider } from "@/features/access/access-provider";
import { GrenadeLineupGuide } from "@/features/grenade-lineups/grenade-lineup-guide";
import { heldMutation, zero } from "./fake-zero";
import { InRouter } from "./in-router";
import { mediaId } from "./media-id";
import { createTestRoot } from "./test-root";
import { accessResults } from "./viewer";

import "@/styles.css";

const grenadeLineup = {
  id: "mid",
  landingSpotId: "window",
  name: "Awesome Mid Smoke",
  grenade: "smoke",
  side: "t",
  throwRadarId: "main",
  throwX: 0.1,
  throwY: 0.9,
  mouseButton: "left",
  jumpThrow: true,
  movement: "standing",
  otherMovement: null,
  airTime: 1.9,
  description: "**Aim** at the antenna, then:\n\n- jump\n- throw",
  videoMediaId: mediaId(9),
  createdById: "author",
  createdAt: 0,
  updatedAt: 0,
  images: Array.map([1, 2, 3], (n) => ({
    mediaId: mediaId(n),
    grenadeLineupId: "mid",
    sortOrder: n,
  })),
  landingSpot: {
    id: "window",
    radarId: "main",
    name: "Window",
    x: 0.5,
    y: 0.5,
    radar: { id: "main", name: "Main", map: { id: "mirage", name: "Mirage" } },
  },
};

vi.mock("@rocicorp/zero/react", () => import("./fake-zero"));

const root = createTestRoot();

const showAs = (permissions: ReadonlyArray<Permission>, shown: unknown) =>
  zero.show({
    ...accessResults({ ownerId: "owner", permissions }),
    "members.byId": { id: "author", name: "Author" },
    "grenadeLineups.byId": shown,
    "tactics.linkingTo": [],
  });

const open = (
  as: { readonly userId: string; readonly permissions: Permission[] },
  shown: unknown = grenadeLineup,
) => {
  showAs(as.permissions, shown);
  root.render(
    <InRouter>
      <AccessProvider userId={as.userId}>
        <GrenadeLineupGuide grenadeLineupId="mid" onClose={() => {}} onEdit={() => {}} />
      </AccessProvider>
    </InRouter>,
  );
};

const openAsViewer = () => open({ userId: "viewer", permissions: ["grenadeLineup.read"] });

const shownImage = (position: number) => page.getByRole("img", { name: `Image ${position} of 3` });

const enlarge = async (position: number) => {
  await page.getByRole("button", { name: `Show image ${position}` }).click();
  await page.getByRole("button", { name: `Enlarge image ${position}` }).click();
  const enlarged = page.getByRole("dialog", { name: "Awesome Mid Smoke" }).last();
  const image = enlarged.getByRole("img");
  await expect.element(image).toHaveAccessibleName(`Image ${position} of 3`);

  return image;
};

const openDialogs = () => page.getByRole("dialog").elements();

test("shows where it lands and how to throw it", async () => {
  openAsViewer();
  await expect.element(page.getByRole("heading", { name: "Awesome Mid Smoke" })).toBeVisible();
  await expect.element(page.getByText("Mirage · Window · T · Smoke")).toBeVisible();
  const details = page.getByRole("definition");
  await expect
    .poll(() => Array.map(details.elements(), (detail) => detail.textContent))
    .toEqual(["Left", "Yes", "Standing", "1.9 s"]);
});

test("shows its description formatted", async () => {
  openAsViewer();
  await expect.element(page.getByText("Aim", { exact: true })).toBeVisible();
  await expect.element(page.getByRole("listitem").filter({ hasText: "jump" })).toBeVisible();
});

test("steps through its images and stops at the last one", async () => {
  openAsViewer();
  await expect.element(shownImage(1)).toBeVisible();

  const next = page.getByRole("button", { name: "Next image" });
  await next.click();
  await expect.element(shownImage(2)).toBeVisible();

  await page.getByRole("button", { name: "Show image 3" }).click();
  await expect.element(shownImage(3)).toBeVisible();
  await expect.element(next).toBeDisabled();
});

test("closing an enlarged image keeps the image the arrow keys reached", async () => {
  openAsViewer();
  const enlarged = await enlarge(3);

  await userEvent.keyboard("{ArrowLeft}");
  await expect.element(enlarged).toHaveAccessibleName("Image 2 of 3");

  await userEvent.keyboard("{Escape}");
  await expect.poll(openDialogs).toHaveLength(1);
  await expect.element(shownImage(2)).toBeVisible();
});

test("an enlarged portrait image fills the height without stretching", async () => {
  openAsViewer();
  const enlarged = await enlarge(2);
  const portrait = enlarged.element();
  assert.instanceOf(portrait, HTMLImageElement);

  portrait.src = `data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="10" height="40"/>`;
  await portrait.decode();

  await expect.poll(() => portrait.height).toBe(portrait.parentElement?.clientHeight);
  expect(portrait.width).toBe(Math.round(portrait.height / 4));
});

test("clicking beside an enlarged image closes it, and clicking the image doesn't", async () => {
  openAsViewer();
  const enlarged = await enlarge(2);

  await enlarged.click();
  expect(openDialogs()).toHaveLength(2);

  const backdrops = document.querySelectorAll('[data-slot="dialog-overlay"]');
  await userEvent.click(backdrops.item(1), { position: { x: 40, y: 40 } });
  await expect.poll(openDialogs).toHaveLength(1);
});

test("plays its video", async () => {
  openAsViewer();
  await page.getByRole("tab", { name: "Video" }).click();
  await expect
    .element(page.getByLabelText("Video of Awesome Mid Smoke"))
    .toHaveAttribute("src", `/api/media/${mediaId(9)}`);
});

test("Members who can only view it aren't offered to edit or delete it", async () => {
  openAsViewer();
  await expect.element(page.getByRole("heading", { name: "Awesome Mid Smoke" })).toBeVisible();
  await expect
    .element(page.getByRole("button", { name: "Edit Grenade Lineup" }))
    .not.toBeInTheDocument();
  await expect
    .element(page.getByRole("button", { name: "Delete Grenade Lineup" }))
    .not.toBeInTheDocument();
});

test("a late delete confirmation cannot close a different Grenade Lineup", async () => {
  const { result, confirm } = heldMutation();
  zero.mutate.mockReturnValueOnce(result);
  const onClose = vi.fn();
  const show = ({ id, name }: { readonly id: string; readonly name: string }) => {
    showAs(["grenadeLineup.create"], { ...grenadeLineup, id, name });
    root.render(
      <InRouter>
        <AccessProvider userId="author">
          <GrenadeLineupGuide grenadeLineupId={id} onClose={onClose} onEdit={() => {}} />
        </AccessProvider>
      </InRouter>,
    );
  };
  show({ id: "mid", name: "Mid" });
  await page.getByRole("button", { name: "Delete Grenade Lineup" }).click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Delete Grenade Lineup" })
    .click();
  await expect.poll(() => zero.mutate.mock.calls.length).toBe(1);
  zero.show({ "grenadeLineups.byId": undefined });
  await expect.element(page.getByRole("heading", { name: "Deleting Mid…" })).toBeVisible();
  show({ id: "other", name: "Other" });
  await expect.element(page.getByRole("heading", { name: "Other" })).toBeVisible();
  await confirm();
  await page.getByRole("tab", { name: "Video" }).click();
  expect(onClose).not.toHaveBeenCalled();
});

test("its author, and Members allowed to, edit and delete it", async () => {
  open({ userId: "author", permissions: ["grenadeLineup.create"] });
  await expect.element(page.getByRole("button", { name: "Edit Grenade Lineup" })).toBeVisible();
  await expect.element(page.getByRole("button", { name: "Delete Grenade Lineup" })).toBeVisible();
  root.unmount();

  open({ userId: "someone", permissions: ["grenadeLineup.create", "grenadeLineup.update"] });
  await expect.element(page.getByRole("button", { name: "Edit Grenade Lineup" })).toBeVisible();
  await expect
    .element(page.getByRole("button", { name: "Delete Grenade Lineup" }))
    .not.toBeInTheDocument();
});

test("shows its media when they arrive after it, as right after it's saved", async () => {
  open(
    { userId: "author", permissions: ["grenadeLineup.create"] },
    {
      ...grenadeLineup,
      images: [],
      videoMediaId: null,
    },
  );
  await expect.element(page.getByRole("heading", { name: "Awesome Mid Smoke" })).toBeVisible();

  zero.show({ "grenadeLineups.byId": grenadeLineup });
  await expect.element(page.getByRole("img", { name: "Image 1 of 3" })).toBeVisible();
  await page.getByRole("tab", { name: "Video" }).click();
  await expect.element(page.getByLabelText("Video of Awesome Mid Smoke")).toBeVisible();
});

const deletionWarning = async () => {
  await page.getByRole("button", { name: "Delete Grenade Lineup" }).click();

  return page.getByRole("alertdialog");
};

test("deleting it says how many Tactics lose it", async () => {
  open({ userId: "author", permissions: ["grenadeLineup.create", "tactic.read"] });
  zero.show({ "tactics.linkingTo": [{ id: "execute" }, { id: "retake" }] });

  const warning = await deletionWarning();
  await expect.element(warning.getByText(/2 Tactics use it and will lose it\./)).toBeVisible();

  zero.show({ "tactics.linkingTo": [{ id: "execute" }] });
  await expect.element(warning.getByText(/1 Tactic uses it and will lose it\./)).toBeVisible();

  zero.show({ "tactics.linkingTo": [] });
  await expect.element(warning.getByText(/No Tactic uses it\./)).toBeVisible();
});

test("deleting it doesn't say whether Tactics use it to Members who can't view Tactics", async () => {
  open({ userId: "author", permissions: ["grenadeLineup.create"] });
  zero.show({ "tactics.linkingTo": [{ id: "execute" }] });

  const warning = await deletionWarning();
  await expect.element(warning.getByText(/Tactics that use it will lose it\./)).toBeVisible();
});

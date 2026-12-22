import type { Permission } from "@cs-grenade/contracts/access";

import { Array, Deferred, Effect, Option } from "effect";
import { useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { resolveAccess } from "@cs-grenade/sync";

import { GrenadeLineupGuide } from "@/features/grenade-lineups/grenade-lineup-guide";
import { InRouter } from "./in-router";

import "@/styles.css";

const mediaId = (n: number) => `00000000-0000-4000-8000-${globalThis.String(n).padStart(12, "0")}`;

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

const viewer = vi.hoisted(() => ({
  userID: "viewer",
  permissions: [] as string[],
}));

const zero = vi.hoisted(() => {
  const listeners = new globalThis.Set<() => void>();
  let shown: unknown;

  return {
    get shown() {
      return shown;
    },
    set shown(next: unknown) {
      shown = next;
      for (const listener of listeners) {
        listener();
      }
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
});

const mutate = vi.hoisted(() => vi.fn());

vi.mock("@rocicorp/zero/react", () => ({
  useQuery: (request: { query: { queryName: string } }) => {
    const shown = useSyncExternalStore(zero.subscribe, () => zero.shown);
    return [
      request.query.queryName === "members.byId" ? { id: "author", name: "Author" } : shown,
      { type: "complete" },
    ];
  },
  useZero: () => ({ mutate }),
}));

vi.mock("@/features/access/access-provider", () => ({
  useAccess: () =>
    resolveAccess({
      userID: viewer.userID,
      ownerID: Option.some("owner"),
      roles: [{ id: "role", rank: 1, permissions: viewer.permissions as Permission[] }],
    }),
}));

const container = document.body.appendChild(document.createElement("div"));
let root = createRoot(container);

afterEach(() => {
  root.unmount();
  root = createRoot(container);
});

const open = (
  as: { userID: string; permissions: Permission[] },
  shown: unknown = grenadeLineup,
) => {
  zero.shown = shown;
  viewer.userID = as.userID;
  viewer.permissions = as.permissions;
  root.render(
    <InRouter>
      <GrenadeLineupGuide grenadeLineupId="mid" onClose={() => {}} onEdit={() => {}} />
    </InRouter>,
  );
};

test("shows where it lands, how to throw it, and its images, video and description", async () => {
  open({ userID: "viewer", permissions: ["grenadeLineup.read"] });
  await expect.element(page.getByRole("heading", { name: "Awesome Mid Smoke" })).toBeVisible();
  await expect.element(page.getByText("Mirage · Window · T · Smoke")).toBeVisible();
  const details = page.getByRole("definition");
  await expect
    .poll(() => Array.map(details.elements(), (detail) => detail.textContent))
    .toEqual(["Left", "Yes", "Standing", "1.9 s"]);
  await expect.element(page.getByText("Aim", { exact: true })).toHaveClass(/font-bold/);
  await expect.element(page.getByRole("listitem").filter({ hasText: "jump" })).toBeVisible();

  await expect.element(page.getByRole("img", { name: "Image 1 of 3" })).toBeVisible();
  await page.getByRole("button", { name: "Next image" }).click();
  await expect.element(page.getByRole("img", { name: "Image 2 of 3" })).toBeVisible();
  await page.getByRole("button", { name: "Show image 3" }).click();
  await expect.element(page.getByRole("img", { name: "Image 3 of 3" })).toBeVisible();
  await expect.element(page.getByRole("button", { name: "Next image" })).toBeDisabled();

  await page.getByRole("button", { name: "Enlarge image 3" }).click();
  const enlarged = page.getByRole("dialog", { name: "Awesome Mid Smoke" }).last();
  await expect.element(enlarged.getByRole("img", { name: "Image 3 of 3" })).toBeVisible();
  await userEvent.keyboard("{ArrowLeft}");
  await expect.element(enlarged.getByRole("img", { name: "Image 2 of 3" })).toBeVisible();
  await userEvent.keyboard("{Escape}");
  await expect.poll(() => page.getByRole("dialog").elements().length).toBe(1);
  await expect.element(page.getByRole("img", { name: "Image 2 of 3" })).toBeVisible();

  await page.getByRole("button", { name: "Enlarge image 2" }).click();
  const image = enlarged.getByRole("img", { name: "Image 2 of 3" });
  await expect.element(image).toBeVisible();
  const portrait = image.element() as HTMLImageElement;
  portrait.src = `data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="10" height="40"/>`;
  await portrait.decode();
  await expect.poll(() => portrait.height).toBe(portrait.parentElement?.clientHeight);
  expect(portrait.width).toBe(Math.round(portrait.height / 4));
  await image.click();
  const backdrops = document.querySelectorAll('[data-slot="dialog-overlay"]');
  expect(backdrops).toHaveLength(2);
  await userEvent.click(backdrops.item(1), { position: { x: 40, y: 40 } });
  await expect.element(page.getByRole("button", { name: "Enlarge image 2" })).toBeVisible();

  await page.getByRole("tab", { name: "Video" }).click();
  await expect
    .element(page.getByLabelText("Video of Awesome Mid Smoke"))
    .toHaveAttribute("src", `/api/media/${mediaId(9)}`);

  await expect.element(page.getByRole("button", { name: "Edit" })).not.toBeInTheDocument();
  await expect.element(page.getByRole("button", { name: "Delete" })).not.toBeInTheDocument();
});

test("a late delete confirmation cannot close a different Grenade Lineup", async () => {
  const confirmation = Deferred.makeUnsafe<{ type: "success" }>();
  mutate.mockReturnValueOnce({
    client: Promise.resolve({ type: "success" }),
    server: Effect.runPromise(Deferred.await(confirmation)),
  });
  const onClose = vi.fn();
  const show = ({ id, name }: { readonly id: string; readonly name: string }) => {
    zero.shown = { ...grenadeLineup, id, name };
    root.render(
      <InRouter>
        <GrenadeLineupGuide grenadeLineupId={id} onClose={onClose} onEdit={() => {}} />
      </InRouter>,
    );
  };
  viewer.userID = "author";
  viewer.permissions = ["grenadeLineup.create"];
  show({ id: "mid", name: "Mid" });
  await page.getByRole("button", { name: "Delete" }).click();
  await page.getByRole("button", { name: "Delete Grenade Lineup" }).click();
  await expect.poll(() => mutate.mock.calls.length).toBe(1);
  zero.shown = undefined;
  await expect.element(page.getByRole("heading", { name: "Loading…" })).toBeVisible();
  show({ id: "other", name: "Other" });
  await expect.element(page.getByRole("heading", { name: "Other" })).toBeVisible();
  await Effect.runPromise(Deferred.succeed(confirmation, { type: "success" as const }));
  await page.getByRole("tab", { name: "Video" }).click();
  expect(onClose).not.toHaveBeenCalled();
});

test("links to the profile of the Member who added it", async () => {
  open({ userID: "viewer", permissions: ["grenadeLineup.read"] });
  await expect
    .element(page.getByRole("link", { name: "Author" }))
    .toHaveAttribute("href", "/members/author");
});

test("its author, and Members allowed to, edit and delete it", async () => {
  open({ userID: "author", permissions: ["grenadeLineup.create"] });
  await expect.element(page.getByRole("button", { name: "Edit" })).toBeVisible();
  await expect.element(page.getByRole("button", { name: "Delete" })).toBeVisible();
  root.unmount();
  root = createRoot(container);

  open({ userID: "someone", permissions: ["grenadeLineup.create", "grenadeLineup.update"] });
  await expect.element(page.getByRole("button", { name: "Edit" })).toBeVisible();
  await expect.element(page.getByRole("button", { name: "Delete" })).not.toBeInTheDocument();
});

test("shows its media when they arrive after it, as right after it's saved", async () => {
  open(
    { userID: "author", permissions: ["grenadeLineup.create"] },
    {
      ...grenadeLineup,
      images: [],
      videoMediaId: null,
    },
  );
  await expect.element(page.getByRole("heading", { name: "Awesome Mid Smoke" })).toBeVisible();

  zero.shown = grenadeLineup;
  await expect.element(page.getByRole("img", { name: "Image 1 of 3" })).toBeVisible();
  await page.getByRole("tab", { name: "Video" }).click();
  await expect.element(page.getByLabelText("Video of Awesome Mid Smoke")).toBeVisible();
});

test("shows a movement described in the Member's own words", async () => {
  open(
    { userID: "viewer", permissions: ["grenadeLineup.read"] },
    { ...grenadeLineup, movement: "other", otherMovement: "Crouch-jumping" },
  );
  await expect
    .poll(() => Array.map(page.getByRole("definition").elements(), (detail) => detail.textContent))
    .toEqual(["Left", "Yes", "Crouch-jumping", "1.9 s"]);
});

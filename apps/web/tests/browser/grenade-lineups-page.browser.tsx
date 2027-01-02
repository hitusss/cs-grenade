import type { Permission } from "@cs-grenade/contracts/access";

import { expect, test, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { AccessProvider } from "@/features/access/access-provider";
import { GrenadeLineupsPage } from "@/features/grenade-lineups/grenade-lineups-page";
import { zero } from "./fake-zero";
import { InRouter } from "./in-router";
import { mediaId } from "./media-id";
import { createTestRoot } from "./test-root";
import { accessResults } from "./viewer";

import "@/styles.css";

const mapNamed = (name: string) => ({
  id: name.toLowerCase(),
  name,
  logoMediaId: mediaId(1),
  radars: [{ id: `${name}-main`, name: `${name} Main`, imageMediaId: mediaId(1) }],
});

const mirage = mapNamed("Mirage");
const inferno = mapNamed("Inferno");

const grenadeLineupOn = (map: typeof mirage, name: string) => ({
  id: name,
  name,
  grenade: "smoke",
  side: "t",
  images: [],
  videoMediaId: null,
  landingSpot: {
    id: `${name}-spot`,
    name: `${name} Spot`,
    radarId: `${map.name}-main`,
    radar: { id: `${map.name}-main`, map },
  },
});

vi.mock("@rocicorp/zero/react", () => import("./fake-zero"));

const root = createTestRoot();

const open = (
  permissions: Permission[],
  {
    maps = [inferno, mirage],
    grenadeLineups = [grenadeLineupOn(mirage, "Window"), grenadeLineupOn(inferno, "Coffins")],
  }: { readonly maps?: unknown[]; readonly grenadeLineups?: unknown[] } = {},
) => {
  zero.show({
    ...accessResults({ ownerId: "owner", permissions }),
    "maps.list": maps,
    "grenadeLineups.list": grenadeLineups,
    "grenadeLineups.landingSpotsOfMap": [],
  });
  root.render(
    <InRouter>
      <AccessProvider userId="viewer">
        <GrenadeLineupsPage />
      </AccessProvider>
    </InRouter>,
  );
};

const addButton = page.getByRole("button", { name: "Add Grenade Lineup" });

test("lists and filters every Map's Grenade Lineups without offering to add one", async () => {
  open(["grenadeLineup.read"]);
  await expect
    .element(page.getByRole("heading", { name: "Grenade Lineups", level: 1 }))
    .toBeVisible();
  await expect.element(page.getByRole("status")).toHaveTextContent("2 of 2");
  await expect.element(addButton).not.toBeInTheDocument();

  await page.getByRole("searchbox").fill("window");
  await expect.element(page.getByRole("status")).toHaveTextContent("1 of 2");
  await expect.element(page.getByRole("link", { name: /Window/ })).toBeVisible();
});

test("adds a Grenade Lineup on the chosen Map", async () => {
  open(["grenadeLineup.create"]);
  await addButton.click();
  await page.getByRole("menuitem", { name: "Mirage" }).click();

  await expect
    .element(page.getByRole("dialog").getByRole("heading", { name: "Add Grenade Lineup" }))
    .toBeVisible();
  expect(zero.onQuery).toHaveBeenCalledWith(
    expect.objectContaining({
      query: expect.objectContaining({ queryName: "grenadeLineups.landingSpotsOfMap" }),
      args: { mapId: "mirage" },
    }),
  );
});

test("is restricted without the Permission to view Grenade Lineups", async () => {
  open(["map.read"]);
  await expect.element(page.getByRole("table")).not.toBeInTheDocument();
  await expect.element(page.getByRole("heading", { name: "Grenade Lineups" })).toBeVisible();
});

const withoutMaps = { maps: [], grenadeLineups: [] };

test("asks Members who can't add Maps to have one added first", async () => {
  open(["grenadeLineup.create"], withoutMaps);
  await expect
    .element(page.getByText("There are no Maps yet. Ask a Member who can add Maps to add one."))
    .toBeVisible();
  root.unmount();

  open(["grenadeLineup.create", "map.create"], withoutMaps);
  await expect.element(page.getByText("Add a Map before adding a Grenade Lineup.")).toBeVisible();
});

const storedOn = (map: typeof mirage, name: string) => {
  const listed = grenadeLineupOn(map, name);

  return {
    ...listed,
    createdById: "viewer",
    version: 1,
    landingSpotId: listed.landingSpot.id,
    landingSpot: { ...listed.landingSpot, x: 0.5, y: 0.5 },
    description: null,
    throwRadarId: listed.landingSpot.radarId,
    throwX: 0.2,
    throwY: 0.8,
    airTime: null,
    mouseButton: "left",
    jumpThrow: false,
    movement: "standing",
    otherMovement: null,
    images: [{ mediaId: mediaId(1) }],
  };
};

test("saving an edit returns to the Grenade Lineup's guide", async () => {
  const window = storedOn(mirage, "Window");
  zero.show({
    "maps.byId": mirage,
    "members.byId": undefined,
    "grenadeLineups.byId": window,
  });
  open(["grenadeLineup.create"], { grenadeLineups: [window] });
  await page.getByRole("link", { name: /Window/ }).click();
  await page.getByRole("button", { name: "Edit Grenade Lineup" }).click();
  await page.getByRole("button", { name: "Save changes" }).click();

  await expect.poll(() => zero.mutate.mock.calls.length).toBe(1);
  await expect.element(page.getByRole("dialog", { name: "Window", exact: true })).toBeVisible();
});

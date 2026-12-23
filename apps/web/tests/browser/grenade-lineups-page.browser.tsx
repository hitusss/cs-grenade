import type { Permission } from "@cs-grenade/contracts/access";

import { Option } from "effect";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { resolveAccess } from "@cs-grenade/sync";

import { GrenadeLineupsPage } from "@/features/grenade-lineups/grenade-lineups-table";
import { InRouter } from "./in-router";

import "@/styles.css";

const mediaId = "00000000-0000-4000-8000-000000000001";

const mapNamed = (name: string) => ({
  id: name.toLowerCase(),
  name,
  logoMediaId: mediaId,
  radars: [{ id: `${name}-main`, name: `${name} Main`, imageMediaId: mediaId }],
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

const shown = vi.hoisted(() => ({
  permissions: [] as string[],
  maps: [] as unknown[],
  grenadeLineups: [] as unknown[],
  landingSpotsOf: [] as string[],
}));

vi.mock("@rocicorp/zero/react", () => ({
  useZero: () => ({ mutate: vi.fn() }),
  useQuery: (request: false | { query: { queryName: string }; args: { mapId: string } }) => {
    if (!request) {
      return [undefined, { type: "unknown" }];
    }

    if (request.query.queryName === "grenadeLineups.landingSpotsOfMap") {
      shown.landingSpotsOf.push(request.args.mapId);
    }

    const results: globalThis.Record<string, unknown> = {
      "maps.list": shown.maps,
      "grenadeLineups.list": shown.grenadeLineups,
      "grenadeLineups.landingSpotsOfMap": [],
    };

    return [results[request.query.queryName], { type: "complete" }];
  },
}));

vi.mock("@/features/access/access-provider", () => ({
  useAccess: () =>
    resolveAccess({
      userID: "viewer",
      ownerID: Option.some("owner"),
      roles: [{ id: "role", rank: 1, permissions: shown.permissions as Permission[] }],
    }),
}));

const container = document.body.appendChild(document.createElement("div"));
let root = createRoot(container);

afterEach(() => {
  root.unmount();
  root = createRoot(container);
});

const open = (
  permissions: Permission[],
  {
    maps = [inferno, mirage],
    grenadeLineups = [grenadeLineupOn(mirage, "Window"), grenadeLineupOn(inferno, "Coffins")],
  }: { maps?: unknown[]; grenadeLineups?: unknown[] } = {},
) => {
  Object.assign(shown, { permissions, maps, grenadeLineups, landingSpotsOf: [] });
  root.render(
    <InRouter>
      <GrenadeLineupsPage />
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
  expect(new globalThis.Set(shown.landingSpotsOf)).toEqual(new globalThis.Set(["mirage"]));
});

test("asks for a Map before a Grenade Lineup can be added", async () => {
  open(["grenadeLineup.create"], { maps: [], grenadeLineups: [] });
  await expect.element(page.getByText("Add a Map before adding a Grenade Lineup.")).toBeVisible();
  await expect.element(addButton).not.toBeInTheDocument();
});

test("is restricted without the Permission to view Grenade Lineups", async () => {
  open(["map.read"]);
  await expect.element(page.getByRole("table")).not.toBeInTheDocument();
  await expect.element(page.getByRole("heading", { name: "Grenade Lineups" })).toBeVisible();
});

import { Array, Option } from "effect";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { resolveAccess } from "@cs-grenade/sync";

import { GrenadeLineupsPage } from "@/features/grenade-lineups/grenade-lineups-table";
import { preloadImage, preloadVideos } from "@/features/media/preload-media";
import { TacticsPage } from "@/features/tactics/tactics-table";
import { InRouter } from "./in-router";

import "@/styles.css";

const mirage = {
  id: "mirage",
  name: "Mirage",
  logoMediaId: "00000000-0000-4000-8000-000000000001",
};

const mainRadar = { id: "mirage-main", name: "Mirage Main", imageMediaId: mirage.logoMediaId };

const numbered = (label: string, position: number) =>
  `${label} ${globalThis.String(position).padStart(2, "0")}`;

const tacticsNumbered = (count: number) =>
  Array.makeBy(count, (index) => ({
    id: `tactic-${index + 1}`,
    name: numbered("Round", index + 1),
    map: mirage,
    side: "t",
  }));

const grenadeLineupNamed = (name: string) => ({
  id: name,
  name,
  grenade: "smoke",
  side: "t",
  createdById: "owner",
  images: [],
  videoMediaId: null,
  description: null,
  airTime: null,
  movement: "standing",
  mouseButton: "left",
  jumpThrow: false,
  otherMovement: null,
  throwRadarId: mainRadar.id,
  throwX: 0.4,
  throwY: 0.4,
  landingSpot: {
    id: `${name}-spot`,
    name: `${name} Spot`,
    x: 0.5,
    y: 0.5,
    radarId: mainRadar.id,
    radar: { ...mainRadar, map: mirage },
  },
});

const shown = vi.hoisted(() => ({
  tactics: [] as unknown[],
  grenadeLineups: [] as unknown[],
  openGrenadeLineup: undefined as unknown,
}));

vi.mock("@/features/media/preload-media", async (original) => ({
  ...(await original<object>()),
  preloadImage: vi.fn(),
  preloadVideos: vi.fn(),
}));

vi.mock("@rocicorp/zero/react", () => ({
  useZero: () => ({ mutate: vi.fn() }),
  useQuery: (request: false | { query: { queryName: string } }) => {
    if (!request) {
      return [undefined, { type: "unknown" }];
    }

    const results: globalThis.Record<string, unknown> = {
      "maps.list": [],
      "maps.byId": { ...mirage, radars: [mainRadar] },
      "tactics.list": shown.tactics,
      "grenadeLineups.list": shown.grenadeLineups,
      "grenadeLineups.byId": shown.openGrenadeLineup,
      "grenadeLineups.landingSpotsOfMap": [],
    };

    return [results[request.query.queryName], { type: "complete" }];
  },
}));

vi.mock("@/features/access/access-provider", () => ({
  useOwnerID: () => Option.some("owner"),
  useAccess: () => resolveAccess({ userID: "owner", ownerID: Option.some("owner"), roles: [] }),
}));

const container = document.body.appendChild(document.createElement("div"));
let root = createRoot(container);

const closePage = () => {
  root.unmount();
  root = createRoot(container);
};

afterEach(() => {
  closePage();
  localStorage.clear();
  vi.clearAllMocks();
});

const showTactics = (count: number) => {
  shown.tactics = tacticsNumbered(count);
  root.render(
    <InRouter>
      <TacticsPage />
    </InRouter>,
  );
};

const showGrenadeLineups = (grenadeLineups: unknown[]) => {
  shown.grenadeLineups = grenadeLineups;
  root.render(
    <InRouter>
      <GrenadeLineupsPage />
    </InRouter>,
  );
};

const next = page.getByRole("button", { name: "Next page" });
const previous = page.getByRole("button", { name: "Previous page" });
const pickPageSize = async (size: string) => {
  await page.getByRole("combobox", { name: "Rows per page" }).click();
  await page.getByRole("option", { name: size, exact: true }).click();
};
const tactic = (position: number) => page.getByRole("link", { name: numbered("Round", position) });

test("Tactics are split into pages while the count covers all of them", async () => {
  showTactics(30);
  await expect.element(page.getByText("Page 1 of 2")).toBeVisible();
  await expect.element(page.getByRole("status")).toHaveTextContent("30 of 30");
  await expect.element(tactic(25)).toBeInTheDocument();
  await expect.element(tactic(26)).not.toBeInTheDocument();
  await expect.element(previous).toBeDisabled();

  await next.click();
  await expect.element(page.getByText("Page 2 of 2")).toBeVisible();
  await expect.element(tactic(26)).toBeInTheDocument();
  await expect.element(tactic(25)).not.toBeInTheDocument();
  await expect.element(next).toBeDisabled();

  await previous.click();
  await expect.element(tactic(1)).toBeInTheDocument();
});

test("Tactics that fit the smallest page size have no page controls", async () => {
  showTactics(10);
  await expect.element(tactic(10)).toBeInTheDocument();
  await expect.element(page.getByRole("navigation")).not.toBeInTheDocument();
});

test("changing the page size keeps the first shown Tactic in view", async () => {
  showTactics(60);
  await next.click();
  await expect.element(tactic(26)).toBeInTheDocument();

  await pickPageSize("10");
  await expect.element(page.getByText("Page 3 of 6")).toBeVisible();
  await expect.element(tactic(26)).toBeInTheDocument();
  await expect.element(tactic(31)).not.toBeInTheDocument();
});

test("a page size that fits every Tactic can be changed back", async () => {
  showTactics(60);
  await pickPageSize("100");
  await expect.element(page.getByText("Page 1 of 1")).toBeVisible();
  await expect.element(tactic(60)).toBeInTheDocument();
  await expect.element(next).toBeDisabled();

  await pickPageSize("25");
  await expect.element(page.getByText("Page 1 of 3")).toBeVisible();
  await expect.element(tactic(26)).not.toBeInTheDocument();
});

test("the chosen page size is remembered for every table", async () => {
  showTactics(60);
  await pickPageSize("10");
  await expect.element(page.getByText("Page 1 of 6")).toBeVisible();

  closePage();
  showTactics(60);
  await expect.element(page.getByText("Page 1 of 6")).toBeVisible();

  closePage();
  showGrenadeLineups(Array.makeBy(30, (index) => grenadeLineupNamed(numbered("Smoke", index + 1))));
  await expect.element(page.getByText("Page 1 of 3")).toBeVisible();
});

test("tables open together share a changed page size", async () => {
  shown.tactics = tacticsNumbered(60);
  shown.grenadeLineups = Array.makeBy(30, (index) =>
    grenadeLineupNamed(numbered("Smoke", index + 1)),
  );
  root.render(
    <InRouter>
      <TacticsPage />
      <GrenadeLineupsPage />
    </InRouter>,
  );
  const tactics = page.getByRole("region", { name: "Tactics" });
  const grenadeLineups = page.getByRole("region", { name: "Grenade Lineups" });
  await grenadeLineups.getByRole("button", { name: "Next page" }).click();

  await tactics.getByRole("combobox", { name: "Rows per page" }).click();
  await page.getByRole("option", { name: "10", exact: true }).click();
  await expect.element(tactics.getByText("Page 1 of 6")).toBeInTheDocument();
  await expect.element(grenadeLineups.getByText("Page 3 of 3")).toBeInTheDocument();
});

test("an unknown saved page size falls back to the default", async () => {
  localStorage.setItem("table-page-size", "7");
  showTactics(60);
  await expect.element(page.getByText("Page 1 of 3")).toBeVisible();
});

test("searching and sorting keep the chosen page size", async () => {
  showTactics(60);
  await pickPageSize("50");
  await page.getByRole("searchbox").fill("round");
  await page.getByRole("button", { name: "Name", exact: true }).click();
  await expect.element(page.getByText("Page 1 of 2")).toBeVisible();
  await expect.element(tactic(11)).toBeInTheDocument();
  await expect.element(tactic(10)).not.toBeInTheDocument();
});

test("searching finds Tactics on other pages and returns to the first page", async () => {
  showTactics(60);
  await next.click();
  await next.click();
  await expect.element(page.getByText("Page 3 of 3")).toBeVisible();

  await page.getByRole("searchbox").fill("round 0");
  await expect.element(tactic(1)).toBeInTheDocument();

  await page.getByRole("searchbox").fill("");
  await expect.element(page.getByText("Page 1 of 3")).toBeVisible();
});

test("sorting returns to the first page", async () => {
  showTactics(30);
  await next.click();
  await page.getByRole("button", { name: "Name", exact: true }).click();
  await expect.element(page.getByText("Page 1 of 2")).toBeVisible();
  await expect.element(tactic(30)).toBeInTheDocument();
});

test("synced changes keep the current page until it no longer exists", async () => {
  showTactics(60);
  await next.click();
  await next.click();
  await expect.element(page.getByText("Page 3 of 3")).toBeVisible();

  showTactics(61);
  await expect.element(page.getByRole("status")).toHaveTextContent("61 of 61");
  await expect.element(page.getByText("Page 3 of 3")).toBeVisible();

  showTactics(30);
  await expect.element(page.getByText("Page 2 of 2")).toBeVisible();
  await expect.element(tactic(30)).toBeInTheDocument();
});

test("Grenade Lineups preload the media of the shown page only", async () => {
  const names = Array.makeBy(30, (index) => numbered("Smoke", index + 1));
  showGrenadeLineups(
    Array.map(names, (name) => ({
      ...grenadeLineupNamed(name),
      images: [{ mediaId: `${name}-image` }],
      videoMediaId: `${name}-video`,
    })),
  );
  const mediaOf = (kind: string, shownNames: string[]) =>
    Array.map(shownNames, (name) => `${name}-${kind}`);
  const preloadedImages = () =>
    Array.map(vi.mocked(preloadImage).mock.calls, ([mediaId]) => mediaId);
  const firstPage = Array.take(names, 25);
  const secondPage = Array.drop(names, 25);

  await expect.poll(preloadedImages).toEqual(mediaOf("image", firstPage));
  expect(vi.mocked(preloadVideos).mock.lastCall).toEqual([mediaOf("video", firstPage)]);

  vi.mocked(preloadImage).mockClear();
  await next.click();
  await expect.poll(preloadedImages).toEqual(mediaOf("image", secondPage));
  expect(vi.mocked(preloadVideos).mock.lastCall).toEqual([mediaOf("video", secondPage)]);
});

test("editing a Grenade Lineup continues when synced changes move it to another page", async () => {
  const window = grenadeLineupNamed("Window");
  const added = Array.makeBy(25, (index) => grenadeLineupNamed(numbered("Added", index + 1)));
  shown.openGrenadeLineup = window;
  showGrenadeLineups([window]);

  await page.getByRole("link", { name: /Window/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Edit" }).click();
  const name = page.getByRole("dialog").getByRole("textbox", { name: "Name", exact: true });
  await name.fill("Window from T Spawn");

  showGrenadeLineups([...added, window]);
  await expect.element(page.getByText("Page 1 of 2")).toBeInTheDocument();
  await expect.element(name).toHaveValue("Window from T Spawn");
});

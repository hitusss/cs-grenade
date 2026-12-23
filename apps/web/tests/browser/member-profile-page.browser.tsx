import type { Permission } from "@cs-grenade/contracts/access";

import { Array, Option } from "effect";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { resolveAccess } from "@cs-grenade/sync";

import { preloadImage, preloadVideos } from "@/features/media/preload-media";
import { MemberProfilePage } from "@/features/members/member-profile-page";
import { InRouter } from "./in-router";

import "@/styles.css";

const mediaId = (n: number) => `00000000-0000-4000-8000-${globalThis.String(n).padStart(12, "0")}`;

const grenadeLineupOn = ({
  id,
  name,
  map,
  side = "ct",
}: {
  readonly id: string;
  readonly name: string;
  readonly map: { id: string; name: string };
  readonly side?: string;
}) => ({
  id,
  name,
  grenade: "flash",
  side,
  images: [{ mediaId: `${id}-image` }],
  videoMediaId: `${id}-video`,
  landingSpot: {
    id: `${id}-spot`,
    name: `${name} Spot`,
    radarId: `${map.id}-main`,
    radar: { id: `${map.id}-main`, map },
  },
});

const mirage = { id: "mirage", name: "Mirage", logoMediaId: mediaId(1) };
const inferno = { id: "inferno", name: "Inferno", logoMediaId: mediaId(2) };

const shown = vi.hoisted(() => ({
  member: undefined as unknown,
  grenadeLineups: [] as unknown[],
  permissions: [] as string[],
  contributions: "populated" as "populated" | "unknown" | "complete",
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
      "members.byId": shown.member,
      "tactics.list": [
        { id: "early", name: "Early round", map: mirage, side: "ct" },
        { id: "late", name: "Late round", map: inferno, side: "t" },
      ],
      "grenadeLineups.list": shown.grenadeLineups,
      "grenadeLineups.byId": {
        ...grenadeLineupOn({ id: "mid", name: "Mid Flash", map: mirage }),
        createdById: "author",
        images: [],
        videoMediaId: mediaId(3),
        description: null,
        airTime: null,
        movement: "standing",
        mouseButton: "left",
      },
      "maps.byId": { ...mirage, radars: [] },
      "grenadeLineups.landingSpotsOfMap": [],
    };
    if (
      shown.contributions !== "populated" &&
      Array.contains(["tactics.list", "grenadeLineups.list"], request.query.queryName)
    ) {
      return [[], { type: shown.contributions }];
    } else {
      return [results[request.query.queryName], { type: "complete" }];
    }
  },
}));

vi.mock("@/features/access/access-provider", () => ({
  useOwnerID: () => Option.some("author"),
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
  shown.contributions = "populated";
  vi.clearAllMocks();
  root.unmount();
  root = createRoot(container);
});

const open = (permissions: Permission[]) => {
  shown.member = {
    id: "author",
    name: "Author",
    image: null,
    createdAt: 0,
    memberRoles: [{ role: { id: "awpers", name: "AWPers", color: null, rank: 2 } }],
  };
  shown.grenadeLineups = [
    grenadeLineupOn({ id: "mid", name: "Mid Flash", map: mirage }),
    grenadeLineupOn({ id: "banana", name: "Banana Flash", map: inferno }),
    grenadeLineupOn({ id: "window", name: "Window Flash", map: mirage, side: "any" }),
  ];
  shown.permissions = permissions;
  root.render(
    <InRouter>
      <MemberProfilePage memberId="author" />
    </InRouter>,
  );
};

test("shows the Member and the Grenade Lineups they added, by Map", async () => {
  open(["member.read", "grenadeLineup.read"]);
  await expect.element(page.getByRole("heading", { name: "Author", level: 1 })).toBeVisible();
  await expect.element(page.getByText("Owner")).toBeVisible();
  await expect.element(page.getByText("AWPers")).toBeVisible();

  const table = page.getByRole("table", { name: "Grenade Lineups" });
  await expect.element(table).toBeVisible();
  const rows = Array.drop(table.getByRole("row").elements(), 1);
  expect(Array.map(rows, (row) => row.children[1]?.textContent)).toEqual([
    "Inferno",
    "Mirage",
    "Mirage",
  ]);

  const mid = page.getByRole("link", { name: /Mid Flash/ });
  await expect.element(mid).toBeVisible();
  expect(mid.element().textContent).toContain("Mid Flash Spot");

  const href = new URL(mid.element().getAttribute("href") ?? "", location.origin);
  expect(href.pathname).toBe("/maps/mirage");
  expect(Object.fromEntries(href.searchParams)).toEqual({
    radar: "mirage-main",
    grenade: "flash",
    side: "ct",
    landingSpot: "mid-spot",
    grenadeLineup: "mid",
  });
});

test("preloads the media of the Grenade Lineups the Member added", async () => {
  open(["member.read", "grenadeLineup.read"]);
  await expect
    .poll(() => Array.map(vi.mocked(preloadImage).mock.calls, ([mediaId]) => mediaId))
    .toEqual(["banana-image", "mid-image", "window-image"]);
  expect(vi.mocked(preloadVideos).mock.lastCall).toEqual([
    ["banana-video", "mid-video", "window-video"],
  ]);
});

test.each(["unknown", "complete"] as const)(
  "shows matching Profile states when contribution queries are %s",
  async (state) => {
    shown.contributions = state;
    open(["member.read", "tactic.read"]);

    for (const name of ["Grenade Lineups", "Tactics"]) {
      await page.getByRole("tab", { name }).click();
      const section = page.getByRole("region", { name });
      if (state === "unknown") {
        await expect.element(section.getByText(`Loading ${name}…`)).toBeVisible();
        await expect.element(section.getByText("0 of 0")).not.toBeInTheDocument();
        await expect.element(section.getByText(`No ${name} yet`)).not.toBeInTheDocument();
      } else {
        await expect.element(section.getByText("0 of 0")).toBeVisible();
        await expect.element(section.getByText(`No ${name} yet`)).toBeVisible();
        await expect
          .element(section.getByText(`${name} Author adds`, { exact: false }))
          .toBeVisible();
      }
    }
  },
);

test("filters a Member’s Tactics independently and links to the Tactic page", async () => {
  open(["member.read", "tactic.read"]);
  await page.getByRole("tab", { name: "Tactics" }).click();

  const section = page.getByRole("region", { name: "Tactics" });
  await section.getByRole("searchbox").fill("early");
  await expect.element(section.getByRole("status")).toHaveTextContent("1 of 2");
  await expect
    .element(section.getByRole("link", { name: "Early round" }))
    .toHaveAttribute("href", "/tactics/early");
  await section.getByRole("button", { name: "T", exact: true }).click();
  await expect.element(section.getByText("No Tactics match these filters.")).toBeVisible();
  await section.getByRole("button", { name: "Reset filters" }).click();
  await expect.element(section.getByRole("status")).toHaveTextContent("2 of 2");
  await page.getByRole("tab", { name: "Grenade Lineups" }).click();
  await expect.element(page.getByRole("table", { name: "Grenade Lineups" })).toBeVisible();
});

test("closing a guide leaves the filtered Profile in place", async () => {
  open(["member.read", "grenadeLineup.read"]);
  await page.getByRole("searchbox").fill("mid");

  const mid = page.getByRole("link", { name: /Mid Flash/ });
  const href = mid.element().getAttribute("href");
  await mid.click();

  const dialog = page.getByRole("dialog");
  await expect.element(dialog).toBeVisible();

  const mapLink = dialog.getByRole("link", { name: "View on Map" });
  await expect.element(mapLink).toBeVisible();
  expect(mapLink.element().getAttribute("href")).toBe(href);
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await expect.element(dialog).not.toBeInTheDocument();
  await expect.element(page.getByRole("searchbox")).toHaveValue("mid");
  await expect.element(page.getByRole("status")).toHaveTextContent("1 of 3");
});

test("sorts Grenade Lineups by name in both directions", async () => {
  open(["member.read", "grenadeLineup.read"]);

  const name = page.getByRole("button", { name: "Name", exact: true });
  const first = () => page.getByRole("link").elements()[0]?.textContent;

  await name.click();
  await expect.poll(first).toContain("Banana Flash");

  await name.click();
  await expect.poll(first).toContain("Window Flash");
});

test("combines table filters and resets them together", async () => {
  open(["member.read", "grenadeLineup.read"]);

  await page.getByRole("combobox", { name: "Map" }).click();
  await page.getByRole("option", { name: "Mirage" }).click();
  await expect.element(page.getByRole("status")).toHaveTextContent("2 of 3");

  await page.getByRole("button", { name: "T", exact: true }).click();
  await expect.element(page.getByRole("status")).toHaveTextContent("1 of 3");
  await expect.element(page.getByRole("link", { name: /Window Flash/ })).toBeVisible();

  await page.getByRole("searchbox").fill("window flash spot");
  await expect.element(page.getByRole("status")).toHaveTextContent("1 of 3");

  await page.getByRole("button", { name: "Smoke" }).click();
  await expect.element(page.getByText("No Grenade Lineups match these filters.")).toBeVisible();

  await page.getByRole("button", { name: "Reset filters" }).click();
  await expect.element(page.getByRole("status")).toHaveTextContent("3 of 3");
});

test("leaves out the Grenade Lineups without the Permission to view them", async () => {
  open(["member.read"]);
  await expect.element(page.getByRole("heading", { name: "Author", level: 1 })).toBeVisible();
  await expect
    .element(page.getByRole("heading", { name: "Grenade Lineups" }))
    .not.toBeInTheDocument();
});

test("says so when the Member can't be shown", async () => {
  open([]);
  shown.member = undefined;

  root.render(
    <InRouter>
      <MemberProfilePage memberId="gone" />
    </InRouter>,
  );
  await expect.element(page.getByRole("heading", { name: "Member not found" })).toBeVisible();
});

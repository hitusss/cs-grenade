import type { Permission } from "@cs-grenade/contracts/access";

import { Option } from "effect";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";

import { resolveAccess } from "@cs-grenade/sync";

import { PreloadQueries } from "@/features/preloading/preload-queries";

const shown = vi.hoisted(() => ({
  mapsType: "unknown",
  permissions: [] as string[],
  preloaded: [] as string[],
  finishGrenadeLineups: (_outcome: "synced" | "failed") => {},
}));

const zero = vi.hoisted(() => ({
  preload: ({ query }: { query: { queryName: string } }) => {
    shown.preloaded.push(query.queryName);
    const complete = new Promise<void>((resolve, reject) => {
      if (query.queryName !== "grenadeLineups.list") {
        return;
      }

      shown.finishGrenadeLineups = (outcome) =>
        outcome === "synced" ? resolve() : reject(new Error("refused"));
    });

    return { cleanup: () => {}, complete };
  },
}));

vi.mock("@rocicorp/zero/react", () => ({
  useZero: () => zero,
  useQuery: () => [[], { type: shown.mapsType }],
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

beforeEach(() => {
  Object.assign(shown, {
    mapsType: "unknown",
    permissions: ["tactic.read"],
    preloaded: [],
  });
});

afterEach(() => {
  root.unmount();
  root = createRoot(container);
});

const render = () => root.render(<PreloadQueries />);

const settled = () => new Promise((resolve) => setTimeout(resolve, 50));

test("preloads Maps, then Grenade Lineups, then Tactics", async () => {
  render();
  await settled();
  expect(shown.preloaded).toEqual([]);

  shown.mapsType = "complete";
  render();
  await expect.poll(() => shown.preloaded).toEqual(["grenadeLineups.list"]);
  await settled();
  expect(shown.preloaded).toEqual(["grenadeLineups.list"]);

  shown.finishGrenadeLineups("synced");
  await expect.poll(() => shown.preloaded).toEqual(["grenadeLineups.list", "tactics.list"]);
});

test("still preloads Tactics when preloading Grenade Lineups fails", async () => {
  shown.mapsType = "complete";
  render();
  await expect.poll(() => shown.preloaded).toEqual(["grenadeLineups.list"]);
  shown.finishGrenadeLineups("failed");
  await expect.poll(() => shown.preloaded).toEqual(["grenadeLineups.list", "tactics.list"]);
});

test("leaves out Tactics without the Permission to view them", async () => {
  Object.assign(shown, { mapsType: "complete", permissions: ["grenadeLineup.read"] });
  render();
  await expect.poll(() => shown.preloaded).toEqual(["grenadeLineups.list"]);
  shown.finishGrenadeLineups("synced");
  await settled();
  expect(shown.preloaded).toEqual(["grenadeLineups.list"]);
});

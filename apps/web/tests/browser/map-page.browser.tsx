import type { Side } from "@cs-grenade/contracts/sides";

import { Option } from "effect";
import { useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { resolveAccess } from "@cs-grenade/sync";

import { MapPage } from "@/features/maps/map-page";

import "@/styles.css";

type Result =
  | { type: "success" }
  | { type: "error"; error: { type: "app"; message: string; details: unknown } };

const nuke = {
  id: "nuke",
  name: "Nuke",
  logoMediaId: "00000000-0000-4000-8000-000000000001",
  radars: [{ id: "upper", name: "Upper", imageMediaId: "00000000-0000-4000-8000-000000000002" }],
};

const zero = vi.hoisted(() => {
  let map: unknown;
  const listeners = new globalThis.Set<() => void>();

  return {
    get map() {
      return map;
    },
    set map(next: unknown) {
      map = next;
      for (const listener of listeners) {
        listener();
      }
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener);

      return () => void listeners.delete(listener);
    },
    answer: undefined as undefined | ((result: Result) => void),
    landingSpots: [] as unknown[],
    owner: true,
    complete: true,
  };
});

const navigate = vi.hoisted(() => vi.fn());

vi.mock("@rocicorp/zero/react", () => ({
  useQuery: (request: false | { query: { queryName: string } }) => {
    const map = useSyncExternalStore(zero.subscribe, () => zero.map);
    if (!request) {
      return [undefined, { type: "unknown" }];
    }

    const results: globalThis.Record<string, unknown> = {
      "maps.byId": map,
      "grenadeLineups.landingSpotsOfMap": zero.landingSpots,
    };

    return [results[request.query.queryName], { type: zero.complete ? "complete" : "unknown" }];
  },
  useZero: () => ({
    mutate: () => {
      zero.map = undefined;

      return {
        client: Promise.resolve({ type: "success" }),
        server: new Promise<Result>((resolve) => {
          zero.answer = (result) => {
            if (result.type === "error") {
              zero.map = nuke;
            }

            resolve(result);
          };
        }),
      };
    },
  }),
}));

vi.mock(import("@tanstack/react-router"), async (importOriginal) => ({
  ...(await importOriginal()),
  useNavigate: () => navigate,
}));

vi.mock("@/features/access/access-provider", () => ({
  useAccess: () =>
    resolveAccess({
      userID: zero.owner ? "owner" : "member",
      ownerID: Option.some("owner"),
      roles: [],
    }),
}));

vi.mock("@/features/maps/map-view", () => ({
  MapView: () => <div className="aspect-square">Radar</div>,
}));

const container = document.body.appendChild(document.createElement("div"));
const root = createRoot(container);

afterEach(() => {
  root.render(null);
  navigate.mockReset();
  zero.owner = true;
  zero.complete = true;
});

test("Maps distinguish loading, missing data and denied access", async () => {
  zero.map = undefined;
  const render = () => root.render(<MapPage mapId="nuke" view={{}} onViewChange={() => {}} />);
  const status = page.getByRole("status");
  zero.complete = false;
  render();
  await expect.element(status).toHaveTextContent("Loading Map…");
  zero.complete = true;
  render();
  await expect.element(status.getByRole("heading", { name: "Map not found" })).toBeVisible();
  zero.owner = false;
  render();
  await expect
    .element(
      status.getByText(
        "You don’t have permission to view Maps. Ask the Owner to grant access, then try again.",
      ),
    )
    .toBeVisible();
});

test("controls align with the Radar on the first frame after switching Maps", () => {
  container.style.cssText = "display:flex;width:1100px;height:720px";

  try {
    for (const id of ["nuke", "mirage"]) {
      zero.map = { ...nuke, id };
      flushSync(() =>
        root.render(<MapPage key={id} mapId={id} view={{}} onViewChange={() => {}} />),
      );
      const radar = page.getByText("Radar", { exact: true }).element().getBoundingClientRect();
      for (const name of ["Add Grenade Lineup", "Delete Map"]) {
        expect(
          page.getByRole("button", { name }).element().getBoundingClientRect().right,
        ).toBeCloseTo(radar.right, 0);
      }
    }
  } finally {
    container.style.cssText = "";
  }
});

const deleteNuke = async () => {
  zero.map = nuke;
  root.render(<MapPage mapId="nuke" view={{}} onViewChange={() => {}} />);
  await page.getByRole("button", { name: "Delete Map" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete Map" }).click();
  await expect.element(page.getByText("Deleting Nuke…")).toBeVisible();
};

test("a refused deletion stays on the Map and says why", async () => {
  await deleteNuke();
  zero.answer!({
    type: "error",
    error: { type: "app", message: "", details: { _tag: "CannotDeleteMap", mapId: "nuke" } },
  });

  await expect
    .element(page.getByRole("alert"))
    .toHaveTextContent(
      "Your Roles do not grant Permission to delete Maps. Check your Roles with the Owner before trying again.",
    );
  await expect.element(page.getByRole("heading", { name: "Nuke" })).toBeVisible();
  expect(navigate).not.toHaveBeenCalled();
});

test("a deletion moves on to all Maps once the server agrees", async () => {
  await deleteNuke();
  expect(navigate).not.toHaveBeenCalled();
  zero.answer!({ type: "success" });

  await expect.poll(() => navigate.mock.calls).toEqual([[{ to: "/maps" }]]);
});

test("leaving a Map during deletion prevents late navigation", async () => {
  await deleteNuke();
  flushSync(() => root.render(<MapPage mapId="mirage" view={{}} onViewChange={() => {}} />));
  expect(page.getByText("Deleting Nuke…").elements()).toHaveLength(0);
  zero.answer!({ type: "success" });
  zero.map = { ...nuke, id: "mirage", name: "Mirage" };
  await expect.element(page.getByRole("heading", { name: "Mirage" })).toBeVisible();
  expect(navigate).not.toHaveBeenCalled();
});

test("unrelated Map renders do not rescan the active Map's Grenade Lineups", () => {
  zero.map = nuke;
  let reads = 0;
  zero.landingSpots = globalThis.Array.from({ length: 100 }, (_, spot) => ({
    id: `spot-${spot}`,
    radarId: "upper",
    name: `Spot ${spot}`,
    x: 0.5,
    y: 0.5,
    grenadeLineups: globalThis.Array.from({ length: 10 }, (_, index) => ({
      id: `${spot}-${index}`,
      get grenade() {
        reads++;
        return "smoke";
      },
      side: "t",
      throwRadarId: "upper",
      images: [],
      videoMediaId: null,
    })),
  }));
  const render = (side: Side) =>
    flushSync(() => root.render(<MapPage mapId="nuke" view={{ side }} onViewChange={() => {}} />));

  try {
    render("t");
    expect(reads).toBeGreaterThanOrEqual(1000);
    reads = 0;
    for (let i = 0; i < 10; i++) {
      render("t");
    }
    expect(reads).toBe(0);
    render("ct");
    expect(reads).toBeGreaterThanOrEqual(1000);
  } finally {
    zero.landingSpots = [];
  }
});

test("what floats over the Map stays under dialogs", async () => {
  zero.map = nuke;
  zero.landingSpots = [
    {
      id: "outside",
      radarId: "upper",
      name: "Outside",
      x: 0.5,
      y: 0.5,
      grenadeLineups: [
        {
          id: "smoke",
          name: "Outside smoke",
          grenade: "smoke",
          side: "t",
          throwRadarId: "upper",
          images: [{ mediaId: "00000000-0000-4000-8000-000000000003" }],
          videoMediaId: "00000000-0000-4000-8000-000000000004",
        },
      ],
    },
  ];

  try {
    root.render(<MapPage mapId="nuke" view={{ landingSpot: "outside" }} onViewChange={() => {}} />);
    const back = page.getByRole("button", { name: "All Landing Spots" });
    await expect.element(back).toBeVisible();
    // Behind a dialog, the page is hidden from the accessibility tree, so keep the element.
    const button = back.element();

    await page.getByRole("button", { name: "Add Grenade Lineup" }).click();
    await expect.element(page.getByRole("dialog")).toBeVisible();
    const box = button.getBoundingClientRect();
    const onTop = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    expect(button.contains(onTop)).toBe(false);
  } finally {
    zero.landingSpots = [];
  }
});

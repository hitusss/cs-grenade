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
    owner: true,
    complete: true,
    retry: undefined as undefined | (() => void),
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
      "grenadeLineups.landingSpotsOfMap": [],
    };

    const loadedType = zero.complete ? "complete" : "unknown";
    const details = zero.retry ? { type: "error", retry: zero.retry } : { type: loadedType };

    return [results[request.query.queryName], details];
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
  zero.retry = undefined;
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

test("a Map that fails to load says why and can be tried again", async () => {
  const retry = vi.fn();
  zero.map = undefined;
  zero.retry = retry;
  root.render(<MapPage mapId="nuke" view={{}} onViewChange={() => {}} />);

  await expect
    .element(page.getByRole("alert"))
    .toHaveTextContent(
      "Could not load this Map because the server could not answer the request. Try again.",
    );
  await page.getByRole("button", { name: "Try again" }).click();
  expect(retry).toHaveBeenCalledOnce();
});

test("a Map already on this device stays visible when refreshing it fails", async () => {
  zero.map = nuke;
  zero.retry = () => {};
  root.render(<MapPage mapId="nuke" view={{}} onViewChange={() => {}} />);

  await expect.element(page.getByRole("heading", { name: "Nuke" })).toBeVisible();
  expect(page.getByRole("alert").elements()).toHaveLength(0);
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

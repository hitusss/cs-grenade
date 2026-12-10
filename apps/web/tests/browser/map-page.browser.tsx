import { useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { resolveAccess } from "@cs-grenade/sync";

import { MapPage } from "@/features/maps/map-page";

import "@/styles.css";

type Result = { type: "success" } | { type: "error"; error: { type: "app"; message: string } };

const nuke = {
  id: "nuke",
  name: "Nuke",
  logoMediaId: "00000000-0000-4000-8000-000000000001",
  radars: [{ id: "upper", name: "Upper", imageMediaId: "00000000-0000-4000-8000-000000000002" }],
};

/** What Zero shows of the Map, and the server's answer to the delete, both set by the test. */
const zero = vi.hoisted(() => {
  let map: unknown;
  const listeners = new Set<() => void>();
  return {
    get map() {
      return map;
    },
    set map(next: unknown) {
      map = next;
      listeners.forEach((listener) => listener());
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    answer: undefined as undefined | ((result: Result) => void),
  };
});
const navigate = vi.hoisted(() => vi.fn());

vi.mock("@rocicorp/zero/react", () => ({
  useQuery: () => [useSyncExternalStore(zero.subscribe, () => zero.map), { type: "complete" }],
  useZero: () => ({
    mutate: () => {
      // Deleting removes the Map locally right away, then waits for the server.
      zero.map = undefined;
      return {
        client: Promise.resolve({ type: "success" }),
        server: new Promise<Result>((resolve) => {
          zero.answer = (result) => {
            // A refusal rolls the local delete back.
            if (result.type === "error") zero.map = nuke;
            resolve(result);
          };
        }),
      };
    },
  }),
}));
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => navigate }));
vi.mock("@/features/access/access-provider", () => ({
  useAccess: () => resolveAccess({ userID: "owner", ownerID: "owner", roles: [] }),
}));
vi.mock("@/features/maps/map-view", () => ({ MapView: () => <div>Radar</div> }));

const container = document.body.appendChild(document.createElement("div"));
const root = createRoot(container);
afterEach(() => {
  root.render(null);
  navigate.mockReset();
});

const deleteNuke = async () => {
  zero.map = nuke;
  root.render(<MapPage mapId="nuke" radarId={undefined} onRadarChange={() => {}} />);
  await page.getByRole("button", { name: "Delete Map" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete Map" }).click();
  await expect.element(page.getByText("Deleting Nuke…")).toBeVisible();
};

test("a refused deletion stays on the Map and says why", async () => {
  await deleteNuke();
  zero.answer!({ type: "error", error: { type: "app", message: "You can't delete Maps." } });

  await expect.element(page.getByRole("alert")).toHaveTextContent("You can't delete Maps.");
  await expect.element(page.getByRole("heading", { name: "Nuke" })).toBeVisible();
  expect(navigate).not.toHaveBeenCalled();
});

test("a deletion moves on to all Maps once the server agrees", async () => {
  await deleteNuke();
  expect(navigate).not.toHaveBeenCalled();
  zero.answer!({ type: "success" });

  await expect.poll(() => navigate.mock.calls).toEqual([[{ to: "/maps" }]]);
});

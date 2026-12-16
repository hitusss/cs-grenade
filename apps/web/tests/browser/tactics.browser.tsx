import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { resolveAccess } from "@cs-grenade/sync";

import { NewTactic } from "@/features/tactics/tactics";
import { InRouter } from "./in-router";

import "@/styles.css";

const maps = [{ id: "mirage", name: "Mirage", radars: [] }];
const landingSpots = [
  {
    id: "mid",
    name: "Mid",
    grenadeLineups: [{ id: "window", name: "Window smoke", grenade: "smoke", side: "t" }],
  },
];
const mutate = vi.fn(() => ({
  client: Promise.resolve({ type: "success" }),
  server: Promise.resolve({ type: "success" }),
}));
vi.mock("@rocicorp/zero/react", () => ({
  useZero: () => ({ mutate }),
  useQuery: (request: false | { query: { queryName: string } }) => [
    !request ? undefined : request.query.queryName === "maps.list" ? maps : landingSpots,
    { type: "complete" },
  ],
}));
vi.mock("@/features/access/access-provider", () => ({
  useAccess: () => resolveAccess({ userID: "owner", ownerID: "owner", roles: [] }),
}));
vi.mock("@/features/tactics/tactic-board", () => ({
  TacticBoard: ({ landingSpots }: { landingSpots: { name: string }[] }) => (
    <div>Radar: {landingSpots.map((item) => item.name).join(", ")}</div>
  ),
}));

test("creates a Tactic with a Map, Side and Grenade Lineup independent of Markdown", async () => {
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  try {
    root.render(
      <InRouter>
        <NewTactic />
      </InRouter>,
    );
    await page.getByRole("textbox", { name: "Tactic name" }).fill("First round");
    const save = page.getByRole("button", { name: "Save Tactic" });
    await expect.element(save).toBeDisabled();
    await page.getByRole("combobox", { name: "Map" }).click();
    await page.getByRole("option", { name: "Mirage" }).click();
    await page.getByRole("button", { name: "T", exact: true }).click();
    await page.getByRole("button", { name: "Add Grenade Lineup" }).click();
    await page.getByRole("searchbox").fill("window");
    await page.getByRole("button", { name: /Window smoke/ }).click();
    await expect.element(page.getByText("Radar: Mid")).toBeVisible();
    await save.click();
    await expect.poll(() => mutate.mock.calls.length).toBe(1);
    expect(mutate).toHaveBeenCalledWith(
      expect.objectContaining({
        args: expect.objectContaining({
          name: "First round",
          mapId: "mirage",
          side: "t",
          description: "",
          grenadeLineupIds: ["window"],
        }),
      }),
    );
  } finally {
    root.unmount();
    container.remove();
  }
});

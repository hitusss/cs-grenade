import { Array, Option } from "effect";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { resolveAccess } from "@cs-grenade/sync";

import { GrenadeLineupGuide } from "@/features/grenade-lineups/grenade-lineup-guide";
import { InRouter } from "./in-router";

import "@/styles.css";

vi.mock("@rocicorp/zero/react", () => ({
  useQuery: () => [
    {
      id: "mid",
      name: "Window".repeat(10),
      side: "any",
      grenade: "smoke",
      mouseButton: "left",
      movement: "standing",
      airTime: null,
      description: null,
      videoMediaId: null,
      images: Array.map([1, 2, 3], (n) => ({ mediaId: `00000000-0000-4000-8000-00000000000${n}` })),
    },
    { type: "complete" },
  ],
  useZero: () => ({ mutate: vi.fn() }),
}));

vi.mock("@/features/access/access-provider", () => ({
  useAccess: () => resolveAccess({ userID: "viewer", ownerID: Option.some("owner"), roles: [] }),
}));

const container = document.body.appendChild(document.createElement("div"));
let root = createRoot(container);

afterEach(() => {
  root.unmount();
  root = createRoot(container);
});

const open = () =>
  root.render(
    <InRouter>
      <GrenadeLineupGuide grenadeLineupId="mid" onClose={() => {}} onEdit={() => {}} />
    </InRouter>,
  );

test("a narrow guide keeps its controls in view and scrolls only the thumbnails sideways", async () => {
  await page.viewport(320, 568);
  open();
  const dialog = page.getByRole("dialog");
  await expect.element(dialog).toBeVisible();
  expect(dialog.element().scrollWidth).toBe(dialog.element().clientWidth);
});

test("arrow keys move thumbnail focus with the selected image", async () => {
  open();
  await page.getByRole("button", { name: "Show image 1" }).click();
  await userEvent.keyboard("{ArrowRight}");
  const second = page.getByRole("button", { name: "Show image 2" });
  await expect.element(second).toHaveAttribute("aria-current", "true");
  await expect.element(second).toHaveFocus();
});

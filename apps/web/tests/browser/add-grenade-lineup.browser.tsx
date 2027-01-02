import { Schema } from "effect";
import { expect, test, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { GrenadeLineupsPage } from "@/features/grenade-lineups/grenade-lineups-page";
import { zero } from "./fake-zero";
import { addImage, clickRadar, radarShown } from "./grenade-lineup-form";
import { InRouter } from "./in-router";
import { mediaId } from "./media-id";
import { createTestRoot } from "./test-root";
import { upload, uploaded } from "./upload";
import { accessResults, AsOwner } from "./viewer";

import "@/styles.css";
import "./serve-images";

const mirage = {
  id: "mirage",
  name: "Mirage",
  logoMediaId: mediaId(1),
  radars: [{ id: "main", name: "Main", imageMediaId: mediaId(2) }],
};

const decodeCreation = Schema.decodeUnknownSync(
  Schema.Struct({ args: Schema.Struct({ id: Schema.String }) }),
);

vi.mock("@rocicorp/zero/react", () => import("./fake-zero"));

const root = createTestRoot();

test("a Grenade Lineup added from the list opens in its guide", async () => {
  zero.show({
    ...accessResults({ ownerId: "owner" }),
    "maps.list": [mirage],
    "maps.byId": mirage,
    "grenadeLineups.list": [],
    "grenadeLineups.landingSpotsOfMap": [],
    "grenadeLineups.byId": undefined,
  });
  root.render(
    <InRouter>
      <AsOwner>
        <GrenadeLineupsPage />
      </AsOwner>
    </InRouter>,
  );

  await page.getByRole("button", { name: "Add Grenade Lineup" }).click();
  await page.getByRole("menuitem", { name: "Mirage" }).click();

  await radarShown("Main");
  await clickRadar("Main", { x: 0.5, y: 0.5 });
  await page.getByLabelText("Landing Spot name").fill("Window");
  await clickRadar("Main", { x: 0.1, y: 0.9 });
  await page.getByLabelText("Name", { exact: true }).fill("Window smoke");
  upload.mockResolvedValueOnce(uploaded(3));
  await addImage({ width: 1 });
  await page.getByRole("dialog").getByRole("button", { name: "Add Grenade Lineup" }).click();

  await expect.poll(() => zero.mutate.mock.calls.length).toBe(1);
  const [request] = zero.mutate.mock.calls[0]!;
  const { args } = decodeCreation(request);
  await expect
    .poll(() => zero.onQuery.mock.calls)
    .toContainEqual([
      expect.objectContaining({
        query: expect.objectContaining({ queryName: "grenadeLineups.byId" }),
        args: { id: args.id },
      }),
    ]);
  await expect.element(page.getByRole("dialog")).toBeVisible();
});

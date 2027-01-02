import type { GrenadeLineupDraft } from "@cs-grenade/contracts/grenade-lineups";
import type { Mutation } from "@/features/sync/mutation";

import { Effect, Schema } from "effect";
import { expect, test, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { LandingSpotChoice, LandingSpotId } from "@cs-grenade/contracts/grenade-lineups";
import { RadarId } from "@cs-grenade/contracts/maps";

import { GrenadeLineupsPage } from "@/features/grenade-lineups/grenade-lineups-page";
import { zero } from "./fake-zero";
import { InRouter } from "./in-router";
import { mediaId } from "./media-id";
import { createTestRoot } from "./test-root";
import { accessResults, AsOwner } from "./viewer";

import "@/styles.css";

const mirage = {
  id: "mirage",
  name: "Mirage",
  logoMediaId: mediaId(1),
  radars: [{ id: "main", name: "Main", imageMediaId: mediaId(2) }],
};

const filledForm: GrenadeLineupDraft = {
  landingSpot: LandingSpotChoice.cases.New.make({
    id: LandingSpotId.make("window"),
    radarId: RadarId.make("main"),
    name: "Window",
    x: 0.5,
    y: 0.5,
  }),
  name: "Window smoke",
  grenade: "smoke",
  side: "t",
  throwPosition: { radarId: RadarId.make("main"), x: 0.1, y: 0.9 },
  mouseButton: "left",
  jumpThrow: false,
  movement: "standing",
  otherMovement: null,
  airTime: null,
  description: null,
  media: { imageMediaIds: [mediaId(3)], videoMediaId: null },
};

const decodeCreation = Schema.decodeUnknownSync(
  Schema.Struct({ args: Schema.Struct({ id: Schema.String }) }),
);

vi.mock("@rocicorp/zero/react", () => import("./fake-zero"));

vi.mock("@/features/grenade-lineups/grenade-lineup-form-dialog", () => ({
  GrenadeLineupFormDialog: ({
    onSave,
    onClose,
  }: {
    readonly onSave: (draft: GrenadeLineupDraft) => Mutation;
    readonly onClose: () => void;
  }) => (
    <button onClick={() => void Effect.runPromise(onSave(filledForm)).then(onClose)}>
      Submit the filled form
    </button>
  ),
}));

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
  await page.getByRole("button", { name: "Submit the filled form" }).click();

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

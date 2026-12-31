import { useQuery } from "@rocicorp/zero/react";
import { Deferred, Effect, Option } from "effect";
import { beforeEach, expect, test, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { RadarId } from "@cs-grenade/contracts/maps";
import { queries } from "@cs-grenade/sync";

import { defaultFilter } from "@/features/grenade-lineups/grenade-lineup-filter";
import {
  emptyGrenadeLineupFields,
  LandingSpotField,
} from "@/features/grenade-lineups/grenade-lineup-form";
import { useGrenadeLineupEditor } from "@/features/grenade-lineups/use-grenade-lineup-editor";
import { MediaChoice } from "@/features/media/media-choice";
import { failedQuery, zero } from "./fake-zero";
import { InRouter } from "./in-router";
import { mediaId } from "./media-id";
import { createTestRoot } from "./test-root";

import "@/styles.css";

vi.mock("@rocicorp/zero/react", () => import("./fake-zero"));

const fields = {
  ...emptyGrenadeLineupFields(defaultFilter),
  name: "Window smoke",
  landingSpot: Option.some(
    LandingSpotField.cases.Existing.make({
      id: "window",
      radarId: "main",
      name: "Window",
      x: 0.5,
      y: 0.5,
    }),
  ),
  throwPosition: Option.some({ radarId: RadarId.make("main"), x: 0.2, y: 0.8 }),
  media: {
    images: [
      MediaChoice.cases.Stored.make({
        mediaId: mediaId(1),
      }),
    ],
    video: Option.none(),
  },
};

const landingSpotsQuery = queries.grenadeLineups.landingSpotsOfMap({ mapId: "mirage" });

function Harness() {
  const [landingSpots, landingSpotDetails] = useQuery(landingSpotsQuery);
  const editor = useGrenadeLineupEditor({
    radars: [],
    landingSpots,
    requiredData: [landingSpotDetails],
    filter: defaultFilter,
    onSaved: () => {},
  });

  return (
    <>
      <button onClick={() => editor.edit("mid", { expectedVersion: 1, fields })}>Edit</button>
      {editor.dialog}
    </>
  );
}

const root = createTestRoot();

beforeEach(async () => {
  zero.show({ "grenadeLineups.byId": { version: 1 }, "grenadeLineups.landingSpotsOfMap": [] });
  root.render(
    <InRouter>
      <Harness />
    </InRouter>,
  );
  await page.getByRole("button", { name: "Edit" }).click();
});

const save = page.getByRole("button", { name: "Save changes" });
const alert = page.getByRole("alert");

test("warns as soon as someone else's change arrives and keeps what the Member typed", async () => {
  const name = page.getByLabelText("Name", { exact: true });
  await name.fill("My name");
  await expect.element(alert).not.toBeInTheDocument();

  zero.show({ "grenadeLineups.byId": { version: 2 } });
  await expect
    .element(alert)
    .toHaveTextContent(
      "This Grenade Lineup changed after you started editing it. Copy anything you want to keep, then cancel and edit the latest version.",
    );
  await expect.element(name).toHaveValue("My name");
  await expect.element(save).toBeDisabled();
});

test("warns when the Grenade Lineup is deleted while it is being edited", async () => {
  zero.show({ "grenadeLineups.byId": undefined });
  await expect
    .element(alert)
    .toHaveTextContent(
      "This Grenade Lineup was deleted after you started editing it. Copy anything you want to keep, then cancel.",
    );
  await expect.element(save).toBeDisabled();
});

test("a Member's own save never warns while the server confirms it", async () => {
  const confirmation = Deferred.makeUnsafe<{ type: "success" }>();
  zero.mutate.mockImplementationOnce(() => {
    zero.show({ "grenadeLineups.byId": { version: 2 } });

    return {
      client: Promise.resolve({ type: "success" }),
      server: Effect.runPromise(Deferred.await(confirmation)),
    };
  });

  await save.click();
  await expect.poll(() => zero.mutate.mock.calls.length).toBe(1);
  expect(zero.mutate).toHaveBeenCalledWith(
    expect.objectContaining({ args: expect.objectContaining({ expectedVersion: 1 }) }),
  );
  await expect.element(page.getByRole("button", { name: "Saving…" })).toBeVisible();
  expect(page.getByLabelText("Name", { exact: true }).element().closest("[inert]")).not.toBeNull();
  await expect.element(alert).not.toBeInTheDocument();

  await Effect.runPromise(Deferred.succeed(confirmation, { type: "success" as const }));
  await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
});

test("the Member can't save until the Map's Landing Spots have loaded", async () => {
  const retry = vi.fn();
  zero.setDetails({ "grenadeLineups.landingSpotsOfMap": failedQuery(retry) });
  await expect
    .element(alert)
    .toHaveTextContent(
      "Could not load this Map’s Radars and Landing Spots because the server could not answer the request. Try again.",
    );
  await expect.element(page.getByRole("button", { name: "Loading the Map…" })).toBeDisabled();
  await page.getByRole("button", { name: "Try again" }).click();
  expect(retry).toHaveBeenCalledOnce();

  zero.setDetails({ "grenadeLineups.landingSpotsOfMap": { type: "complete" } });
  await expect.element(save).toBeEnabled();
  await expect.element(alert).not.toBeInTheDocument();
});

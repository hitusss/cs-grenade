import { flushSync } from "react-dom";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { Rejection } from "@cs-grenade/sync";

import { AccessProvider } from "@/features/access/access-provider";
import { MapPage } from "@/features/maps/map-page";
import { failedQuery, heldMutation, zero } from "./fake-zero";
import { InRouter } from "./in-router";
import { mediaId } from "./media-id";
import { createTestRoot } from "./test-root";
import { accessResults, AsOwner } from "./viewer";

import "@/styles.css";

const nuke = {
  id: "nuke",
  name: "Nuke",
  version: 1,
  createdById: null,
  logoMediaId: mediaId(1),
  radars: [{ id: "upper", name: "Upper", imageMediaId: mediaId(2) }],
};

const navigate = vi.hoisted(() => vi.fn());

vi.mock("@rocicorp/zero/react", () => import("./fake-zero"));

vi.mock(import("@tanstack/react-router"), async (importOriginal) => ({
  ...(await importOriginal()),
  useNavigate: () => navigate,
}));

vi.mock("@/features/maps/map-view", () => ({
  MapView: () => <div className="aspect-square">Radar</div>,
}));

const root = createTestRoot();

const showMap = (map: unknown) => zero.show({ "maps.byId": map });

let held = heldMutation();

beforeEach(() => {
  zero.show({
    ...accessResults({ ownerId: "owner" }),
    "grenadeLineups.landingSpotsOfMap": [],
    "members.byId": undefined,
  });
  held = heldMutation();
  zero.mutate.mockImplementation(() => {
    showMap(undefined);

    return held.result;
  });
});

afterEach(() => {
  navigate.mockReset();
});

test("Maps distinguish loading, missing data and denied access", async () => {
  showMap(undefined);
  const render = (userId = "owner") =>
    root.render(
      <InRouter>
        <AccessProvider key={userId} userId={userId}>
          <MapPage mapId="nuke" view={{}} onViewChange={() => {}} />
        </AccessProvider>
      </InRouter>,
    );
  const status = page.getByRole("status");
  zero.setDetails({ "maps.byId": { type: "unknown" } });
  render();
  await expect.element(status).toHaveTextContent("Loading Map…");
  zero.setDetails({ "maps.byId": { type: "complete" } });
  render();
  await expect.element(status.getByRole("heading", { name: "Map not found" })).toBeVisible();
  render("member");
  await expect
    .element(status.getByText("You can't view Maps. Ask the Owner to review your Permissions."))
    .toBeVisible();
});

test("a Map that fails to load says why and can be tried again", async () => {
  const retry = vi.fn();
  showMap(undefined);
  zero.setDetails({ "maps.byId": failedQuery(retry) });
  root.render(
    <InRouter>
      <AsOwner>
        <MapPage mapId="nuke" view={{}} onViewChange={() => {}} />
      </AsOwner>
    </InRouter>,
  );

  await expect
    .element(page.getByRole("alert"))
    .toHaveTextContent(
      "Could not load this Map because the server could not answer the request. Try again.",
    );
  await page.getByRole("button", { name: "Try again" }).click();
  expect(retry).toHaveBeenCalledOnce();
});

test("a Map already on this device stays visible when refreshing it fails", async () => {
  showMap(nuke);
  zero.setDetails({ "maps.byId": failedQuery() });
  root.render(
    <InRouter>
      <AsOwner>
        <MapPage mapId="nuke" view={{}} onViewChange={() => {}} />
      </AsOwner>
    </InRouter>,
  );

  await expect.element(page.getByRole("heading", { name: "Nuke" })).toBeVisible();
  expect(page.getByRole("alert").elements()).toHaveLength(0);
});

const deleteNuke = async () => {
  showMap(nuke);
  root.render(
    <InRouter>
      <AsOwner>
        <MapPage mapId="nuke" view={{}} onViewChange={() => {}} />
      </AsOwner>
    </InRouter>,
  );
  await page.getByRole("button", { name: "Delete Map" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete Map" }).click();
  await expect.element(page.getByText("Deleting Nuke…")).toBeVisible();
};

test("a refused deletion stays on the Map and says why", async () => {
  await deleteNuke();
  showMap(nuke);
  await held.refuse(Rejection.cases.CannotDeleteMap.make({ mapId: "nuke" }));

  await expect
    .element(page.getByRole("alert"))
    .toHaveTextContent("You can't delete this Map. Ask the Owner to review your Permissions.");
  await expect.element(page.getByRole("heading", { name: "Nuke" })).toBeVisible();
  expect(navigate).not.toHaveBeenCalled();
});

test("a deletion moves on to all Maps once the server agrees", async () => {
  await deleteNuke();
  expect(navigate).not.toHaveBeenCalled();
  await held.confirm();

  await expect.poll(() => navigate.mock.calls).toEqual([[{ to: "/maps", replace: true }]]);
});

test("leaving a Map during deletion prevents late navigation", async () => {
  await deleteNuke();
  flushSync(() =>
    root.render(
      <InRouter>
        <AsOwner>
          <MapPage mapId="mirage" view={{}} onViewChange={() => {}} />
        </AsOwner>
      </InRouter>,
    ),
  );
  expect(page.getByText("Deleting Nuke…").elements()).toHaveLength(0);
  await held.confirm();
  showMap({ ...nuke, id: "mirage", name: "Mirage" });
  await expect.element(page.getByRole("heading", { name: "Mirage" })).toBeVisible();
  expect(navigate).not.toHaveBeenCalled();
});

const openEditor = async (userId = "owner") => {
  root.render(
    <InRouter>
      <AccessProvider key={userId} userId={userId}>
        <MapPage mapId="nuke" view={{}} onViewChange={() => {}} />
      </AccessProvider>
    </InRouter>,
  );
  await page.getByRole("button", { name: "Edit Map" }).click();
};

const name = page.getByLabelText("Name", { exact: true });
const save = page.getByRole("button", { name: "Save changes" });
const alert = page.getByRole("alert");

test("warns as soon as someone else's change arrives, and reopening edits the latest Map", async () => {
  showMap(nuke);
  await openEditor();
  await name.fill("My name");
  await expect.element(alert).not.toBeInTheDocument();

  const lower = { id: "lower", name: "Lower", imageMediaId: mediaId(3) };
  showMap({ ...nuke, version: 2, radars: [...nuke.radars, lower] });
  await expect
    .element(alert)
    .toHaveTextContent(
      "This Map changed after you started editing it. Copy anything you want to keep, then cancel and edit the latest version.",
    );
  await expect.element(name).toHaveValue("My name");
  await expect.element(save).toBeDisabled();

  await page.getByRole("button", { name: "Cancel" }).click();
  await page.getByRole("button", { name: "Discard changes" }).click();
  await page.getByRole("button", { name: "Edit Map" }).click();
  await expect.element(name).toHaveValue("Nuke");
  await expect.element(page.getByRole("listitem", { name: "Radar 2" })).toBeVisible();
  await expect.element(alert).not.toBeInTheDocument();

  await save.click();
  await expect.poll(() => zero.mutate.mock.calls.length).toBe(1);
  expect(zero.mutate).toHaveBeenCalledWith(
    expect.objectContaining({ args: expect.objectContaining({ expectedVersion: 2 }) }),
  );
});

test("a Map deleted while it is edited keeps what the Member typed", async () => {
  showMap(nuke);
  await openEditor();
  await name.fill("My name");

  showMap(undefined);
  await expect
    .element(page.getByRole("dialog").getByRole("alert"))
    .toHaveTextContent(
      "This Map was deleted after you started editing it. Copy anything you want to keep, then cancel.",
    );
  await expect.element(name).toHaveValue("My name");
  await expect.element(save).toBeDisabled();

  await page.getByRole("button", { name: "Cancel" }).click();
  await page.getByRole("button", { name: "Discard changes" }).click();
  await expect.element(page.getByRole("heading", { name: "Map not found" })).toBeVisible();
});

test("a Grenade Lineup form stays open with what the Member typed when its Map is deleted", async () => {
  showMap(nuke);
  root.render(
    <InRouter>
      <AsOwner>
        <MapPage mapId="nuke" view={{}} onViewChange={() => {}} />
      </AsOwner>
    </InRouter>,
  );
  await page.getByRole("button", { name: "Add Grenade Lineup" }).click();
  await name.fill("My smoke");

  showMap(undefined);
  await expect.element(page.getByText("Map not found")).toBeInTheDocument();
  await expect.element(name).toHaveValue("My smoke");
});

test("a Member's own save locks the form and never warns while the server confirms it", async () => {
  zero.mutate.mockImplementationOnce(() => {
    showMap({ ...nuke, version: 2 });

    return held.result;
  });
  showMap(nuke);
  await openEditor();
  await save.click();
  await expect.element(page.getByRole("button", { name: "Saving…" })).toBeVisible();
  expect(name.element().closest("[inert]")).not.toBeNull();
  await expect.element(alert).not.toBeInTheDocument();

  await held.confirm();
  await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
});

test("Landing Spots that fail to load are explained and block adding a Grenade Lineup", async () => {
  const retry = vi.fn();
  showMap(nuke);
  zero.setDetails({ "grenadeLineups.landingSpotsOfMap": failedQuery(retry) });
  root.render(
    <InRouter>
      <AsOwner>
        <MapPage mapId="nuke" view={{}} onViewChange={() => {}} />
      </AsOwner>
    </InRouter>,
  );

  await expect
    .element(alert)
    .toHaveTextContent(
      "Could not load this Map's Grenade Lineups because the server could not answer the request. Try again.",
    );
  await expect.element(page.getByRole("button", { name: "Add Grenade Lineup" })).toBeDisabled();
  await page.getByRole("button", { name: "Try again" }).click();
  expect(retry).toHaveBeenCalledOnce();
});

test("Members who can add Maps can edit and delete the ones they added", async () => {
  zero.show(accessResults({ ownerId: "owner", permissions: ["map.create"] }));
  showMap({ ...nuke, createdById: "scout" });
  await openEditor("scout");
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect.element(page.getByRole("button", { name: "Delete Map" })).toBeVisible();

  showMap({ ...nuke, createdById: "someone" });
  await expect.element(page.getByRole("button", { name: "Edit Map" })).not.toBeInTheDocument();
  await expect.element(page.getByRole("button", { name: "Delete Map" })).not.toBeInTheDocument();
});

const smokeBy = (createdById: string) => ({
  id: "window",
  radarId: "upper",
  name: "Window",
  x: 0.5,
  y: 0.5,
  grenadeLineups: [
    {
      id: "smoke",
      name: "Window smoke",
      grenade: "smoke",
      side: "t",
      createdById,
      throwRadarId: "upper",
      throwX: 0.1,
      throwY: 0.9,
      images: [],
      videoMediaId: null,
    },
  ],
});

const openMapAsItsCreator = () => {
  zero.show({
    ...accessResults({
      ownerId: "owner",
      permissions: ["map.create", "grenadeLineup.create", "tactic.create"],
    }),
    "grenadeLineups.landingSpotsOfMap": [smokeBy("scout")],
    "tactics.ofMap": [{ id: "execute", createdById: "scout" }],
  });
  showMap({ ...nuke, createdById: "scout" });
  root.render(
    <InRouter>
      <AccessProvider userId="scout">
        <MapPage mapId="nuke" view={{}} onViewChange={() => {}} />
      </AccessProvider>
    </InRouter>,
  );
};

const deleteMap = page.getByRole("button", { name: "Delete Map" });

test("a Map's creator isn't offered to delete it while it holds content they can't delete", async () => {
  openMapAsItsCreator();
  await expect.element(deleteMap).toBeVisible();

  zero.show({ "tactics.ofMap": [{ id: "execute", createdById: "someone" }] });
  await expect.element(deleteMap).not.toBeInTheDocument();

  zero.show({ "tactics.ofMap": [] });
  await expect.element(deleteMap).toBeVisible();

  zero.show({ "grenadeLineups.landingSpotsOfMap": [smokeBy("someone")] });
  await expect.element(deleteMap).not.toBeInTheDocument();
  await expect.element(page.getByRole("button", { name: "Edit Map" })).toBeVisible();
});

test("a Map whose Tactics fail to load says why its creator can't delete it yet", async () => {
  const retry = vi.fn();
  zero.setDetails({ "tactics.ofMap": failedQuery(retry) });
  openMapAsItsCreator();

  await expect
    .element(alert)
    .toHaveTextContent(
      "Could not load this Map's Tactics because the server could not answer the request. Try again.",
    );
  await expect.element(deleteMap).not.toBeInTheDocument();
  await page.getByRole("button", { name: "Try again" }).click();
  expect(retry).toHaveBeenCalledOnce();

  zero.setDetails({ "tactics.ofMap": { type: "complete" } });
  await expect.element(deleteMap).toBeVisible();
});

test("a Map says who added it", async () => {
  zero.show({ "members.byId": { id: "scout", name: "Scout", image: null } });
  showMap({ ...nuke, createdById: "scout" });
  root.render(
    <InRouter>
      <AsOwner>
        <MapPage mapId="nuke" view={{}} onViewChange={() => {}} />
      </AsOwner>
    </InRouter>,
  );

  await expect.element(page.getByRole("link", { name: "Scout" })).toBeVisible();
});

test("cancelling a Grenade Lineup edit on the Map returns to its guide", async () => {
  const landingSpot = smokeBy("owner");
  const grenadeLineup = {
    ...landingSpot.grenadeLineups[0]!,
    mouseButton: "left",
    jumpThrow: false,
    movement: "standing",
    otherMovement: null,
    airTime: null,
    description: null,
    landingSpotId: landingSpot.id,
    version: 1,
    landingSpot,
  };
  zero.show({
    "grenadeLineups.landingSpotsOfMap": [landingSpot],
    "grenadeLineups.byId": grenadeLineup,
    "tactics.linkingTo": [],
  });
  showMap(nuke);
  const onViewChange = vi.fn();
  root.render(
    <InRouter>
      <AsOwner>
        <MapPage mapId="nuke" view={{ grenadeLineup: "smoke" }} onViewChange={onViewChange} />
      </AsOwner>
    </InRouter>,
  );

  await page.getByRole("button", { name: "Edit Grenade Lineup" }).click();
  await expect.element(page.getByRole("dialog", { name: "Edit Window smoke" })).toBeVisible();
  await page.getByRole("button", { name: "Cancel" }).click();

  await expect
    .element(page.getByRole("dialog", { name: "Window smoke", exact: true }))
    .toBeVisible();
  expect(onViewChange).not.toHaveBeenCalled();
});

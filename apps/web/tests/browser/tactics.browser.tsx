import { Array, pipe } from "effect";
import { beforeEach, expect, test, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { Rejection } from "@cs-grenade/sync";

import { AccessProvider } from "@/features/access/access-provider";
import { NewTacticPage } from "@/features/tactics/new-tactic-page";
import { TacticPage } from "@/features/tactics/tactic-page";
import { failedQuery, heldMutation, refusedMutation, zero } from "./fake-zero";
import { goTo, InRouter, routerPath } from "./in-router";
import { mediaId } from "./media-id";
import { createTestRoot } from "./test-root";
import { accessResults, AsOwner } from "./viewer";

import "@/styles.css";

const mirage = { id: "mirage", name: "Mirage", radars: [] };

const landingSpots = [
  {
    id: "mid",
    name: "Mid",
    grenadeLineups: Array.map(["Window", "Short"], (name) => ({
      id: name.toLowerCase(),
      name: `${name} smoke`,
      grenade: "smoke",
      side: "t",
      images: [{ mediaId: `${name}-aim` }, { mediaId: `${name}-throw` }],
      videoMediaId: `${name}-video`,
    })),
  },
];

const tactic = {
  id: "first",
  name: "First round",
  mapId: "mirage",
  side: "t",
  description: null,
  createdById: "author",
  drawings: [],
  version: 1,
  links: [{ grenadeLineupId: "window" }],
};

vi.mock("@/features/media/preload-media", () => ({
  preloadImage: vi.fn(),
  preloadVideos: vi.fn(),
}));

vi.mock("@/features/media/save-data", () => ({
  savesData: () => false,
}));

vi.mock("@rocicorp/zero/react", () => import("./fake-zero"));

vi.mock("@/features/tactics/tactic-board", () => ({
  TacticBoard: ({ landingSpots }: { readonly landingSpots: { name: string }[] }) => (
    <div>
      Radar:{" "}
      {pipe(
        landingSpots,
        Array.map((item) => item.name),
        Array.join(", "),
      )}
    </div>
  ),
}));

const root = createTestRoot();

beforeEach(() =>
  zero.show({
    ...accessResults({ ownerId: "owner" }),
    "maps.list": [mirage],
    "tactics.byId": tactic,
    "members.byId": undefined,
    "grenadeLineups.landingSpotsOfMap": landingSpots,
  }),
);

test("creates a Tactic with a Map, Side and Grenade Lineup independent of Markdown", async () => {
  root.render(
    <InRouter>
      <AsOwner>
        <NewTacticPage />
      </AsOwner>
    </InRouter>,
  );

  await page.getByRole("textbox", { name: "Name", exact: true }).fill("First round");
  const save = page.getByRole("button", { name: "Add Tactic" });
  await expect.element(save).toBeDisabled();
  await page.getByRole("combobox", { name: "Map" }).click();
  await page.getByRole("option", { name: "Mirage" }).click();
  await page.getByRole("button", { name: "T", exact: true }).click();

  await page.getByRole("button", { name: "Add Grenade Lineup" }).click();
  await page.getByRole("searchbox").fill("window");
  await page.getByRole("button", { name: /Window smoke/ }).click();
  await expect.element(page.getByText("Radar: Mid")).toBeVisible();

  await save.click();
  await expect.poll(() => zero.mutate.mock.calls.length).toBe(1);
  expect(zero.mutate).toHaveBeenCalledWith(
    expect.objectContaining({
      args: expect.objectContaining({
        name: "First round",
        mapId: "mirage",
        side: "t",
        description: null,
        grenadeLineupIds: ["window"],
      }),
    }),
  );
});

test("a refused save says why and lets the Member save again", async () => {
  zero.mutate.mockReturnValueOnce(
    refusedMutation(Rejection.cases.CannotCreateTactic.make({ tacticId: "round" })),
  );

  root.render(
    <InRouter>
      <AsOwner>
        <NewTacticPage />
      </AsOwner>
    </InRouter>,
  );

  await page.getByRole("textbox", { name: "Name", exact: true }).fill("First round");
  await page.getByRole("combobox", { name: "Map" }).click();
  await page.getByRole("option", { name: "Mirage" }).click();
  const save = page.getByRole("button", { name: "Add Tactic" });
  await save.click();

  await expect
    .element(page.getByRole("alert"))
    .toHaveTextContent("You can't add Tactics. Ask the Owner to review your Permissions.");
  await expect.element(save).toBeEnabled();
});

const staleTactic =
  "This Tactic changed after you started editing it. Copy anything you want to keep, then cancel and edit the latest version.";

test("editing a Tactic warns as soon as someone else's change arrives and keeps the draft", async () => {
  root.render(
    <InRouter>
      <AsOwner>
        <TacticPage tacticId={tactic.id} />
      </AsOwner>
    </InRouter>,
  );
  await page.getByRole("button", { name: "Edit Tactic" }).click();
  const name = page.getByRole("textbox", { name: "Name", exact: true });
  await name.fill("My name");
  await expect.element(page.getByRole("alert")).not.toBeInTheDocument();

  zero.show({ "tactics.byId": { ...tactic, name: "Their name", version: 2 } });
  await expect.element(page.getByRole("alert")).toHaveTextContent(staleTactic);
  await expect.element(name).toHaveValue("My name");
  await expect.element(page.getByRole("button", { name: "Save changes" })).toBeDisabled();

  await page.getByRole("button", { name: "Cancel" }).click();
  await page.getByRole("button", { name: "Discard changes" }).click();
  await page.getByRole("button", { name: "Edit Tactic" }).click();
  await expect.element(name).toHaveValue("Their name");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect.poll(() => zero.mutate.mock.calls.length).toBe(1);
  expect(zero.mutate).toHaveBeenCalledWith(
    expect.objectContaining({ args: expect.objectContaining({ expectedVersion: 2 }) }),
  );
});

test("a Member's own Tactic save never warns while the server confirms it", async () => {
  const { result, confirm } = heldMutation();
  zero.mutate.mockImplementationOnce(() => {
    zero.show({ "tactics.byId": { ...tactic, version: 2 } });

    return result;
  });

  root.render(
    <InRouter>
      <AsOwner>
        <TacticPage tacticId={tactic.id} />
      </AsOwner>
    </InRouter>,
  );
  await page.getByRole("button", { name: "Edit Tactic" }).click();
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect.poll(() => zero.mutate.mock.calls.length).toBe(1);
  await expect.element(page.getByRole("button", { name: "Saving…" })).toBeDisabled();
  await expect.element(page.getByRole("alert")).not.toBeInTheDocument();

  await confirm();
  await expect.element(page.getByRole("button", { name: "Edit Tactic" })).toBeVisible();
  await expect.element(page.getByRole("alert")).not.toBeInTheDocument();
});

test("a new Tactic saved after the Member leaves does not bring them back", async () => {
  const { result, confirm } = heldMutation();
  zero.mutate.mockReturnValueOnce(result);

  root.render(
    <InRouter>
      <AsOwner>
        <NewTacticPage />
      </AsOwner>
    </InRouter>,
  );
  const startPath = routerPath();
  await page.getByRole("textbox", { name: "Name", exact: true }).fill("First round");
  await page.getByRole("combobox", { name: "Map" }).click();
  await page.getByRole("option", { name: "Mirage" }).click();
  await page.getByRole("button", { name: "Add Tactic" }).click();
  await expect.poll(() => zero.mutate.mock.calls.length).toBe(1);

  await openTactic();
  await confirm();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect.element(page.getByRole("button", { name: "Edit Tactic" })).toBeVisible();
  expect(routerPath()).toBe(startPath);
});

test("a Tactic deleted while it is edited keeps the draft and can be saved as a new Tactic", async () => {
  zero.mutate.mockReturnValueOnce(
    refusedMutation(Rejection.cases.CannotCreateTactic.make({ tacticId: "round" })),
  );

  root.render(
    <InRouter>
      <AsOwner>
        <TacticPage tacticId={tactic.id} />
      </AsOwner>
    </InRouter>,
  );
  await page.getByRole("button", { name: "Edit Tactic" }).click();
  const name = page.getByRole("textbox", { name: "Name", exact: true });
  await name.fill("My name");

  zero.show({ "tactics.byId": undefined });
  await expect
    .element(page.getByRole("alert"))
    .toHaveTextContent(
      "This Tactic was deleted after you started editing it. Save your draft as a new Tactic to keep it.",
    );
  await expect.element(name).toHaveValue("My name");

  await page.getByRole("button", { name: "Save as new Tactic" }).click();
  await expect
    .element(page.getByRole("alert"))
    .toHaveTextContent("You can't add Tactics. Ask the Owner to review your Permissions.");
  await expect.element(name).toHaveValue("My name");

  await page.getByRole("button", { name: "Add Tactic" }).click();
  await expect.poll(routerPath).toMatch(/^\/tactics\/(?!first$).+/);
  expect(zero.mutate).toHaveBeenCalledTimes(2);
  expect(zero.mutate).toHaveBeenLastCalledWith(
    expect.objectContaining({
      args: expect.objectContaining({ name: "My name", grenadeLineupIds: ["window"] }),
    }),
  );
  expect(zero.mutate).not.toHaveBeenCalledWith(
    expect.objectContaining({ args: expect.objectContaining({ id: tactic.id }) }),
  );
});

test("a draft whose Map was deleted too can be copied, and cancelling shows the Tactic is gone", async () => {
  root.render(
    <InRouter>
      <AsOwner>
        <TacticPage tacticId={tactic.id} />
      </AsOwner>
    </InRouter>,
  );
  await page.getByRole("button", { name: "Edit Tactic" }).click();
  const name = page.getByRole("textbox", { name: "Name", exact: true });
  await name.fill("My name");

  zero.show({ "maps.list": [] });
  zero.show({ "tactics.byId": undefined });
  await expect
    .element(page.getByRole("alert"))
    .toHaveTextContent(
      "This Tactic was deleted after you started editing it. Copy anything you want to keep, then cancel.",
    );
  await expect.element(name).toHaveValue("My name");
  await expect.element(page.getByRole("button", { name: "Save changes" })).toBeDisabled();

  await page.getByRole("button", { name: "Cancel" }).click();
  await page.getByRole("button", { name: "Discard changes" }).click();
  await expect.element(page.getByRole("heading", { name: "Tactic not found" })).toBeVisible();
});

test("saving a Tactic without a name says what is missing and sends nothing", async () => {
  root.render(
    <InRouter>
      <AsOwner>
        <TacticPage tacticId={tactic.id} />
      </AsOwner>
    </InRouter>,
  );
  await page.getByRole("button", { name: "Edit Tactic" }).click();
  const name = page.getByRole("textbox", { name: "Name", exact: true });
  const save = page.getByRole("button", { name: "Save changes" });
  await name.fill(" ");
  await save.click();
  await expect
    .element(page.getByRole("alert"))
    .toHaveTextContent("The Tactic name is missing. Enter a name.");
  expect(zero.mutate).not.toHaveBeenCalled();

  await name.fill("Second round");
  await expect.element(page.getByRole("alert")).not.toBeInTheDocument();
  await save.click();
  await expect.poll(() => zero.mutate.mock.calls.length).toBe(1);
  expect(zero.mutate).toHaveBeenCalledWith(
    expect.objectContaining({ args: expect.objectContaining({ name: "Second round" }) }),
  );
});

test("a new Tactic saved without a name says the name is missing", async () => {
  root.render(
    <InRouter>
      <AsOwner>
        <NewTacticPage />
      </AsOwner>
    </InRouter>,
  );
  await page.getByRole("combobox", { name: "Map" }).click();
  await page.getByRole("option", { name: "Mirage" }).click();
  await expect.element(page.getByRole("alert")).not.toBeInTheDocument();

  await page.getByRole("button", { name: "Add Tactic" }).click();
  await expect
    .element(page.getByRole("alert"))
    .toHaveTextContent("The Tactic name is missing. Enter a name.");
  expect(zero.mutate).not.toHaveBeenCalled();
});

test("a Map that fails to refresh says why its Tactic can't be edited and can be tried again", async () => {
  const retry = vi.fn();
  zero.setDetails({ "maps.list": failedQuery(retry) });
  root.render(
    <InRouter>
      <AsOwner>
        <TacticPage tacticId="first" />
      </AsOwner>
    </InRouter>,
  );

  await expect
    .element(page.getByRole("alert"))
    .toHaveTextContent(
      "Could not load this Map because the server could not answer the request. Try again.",
    );
  await expect.element(page.getByText("Radar: Mid")).toBeVisible();
  const edit = page.getByRole("button", { name: "Edit Tactic" });
  await expect.element(edit).toBeDisabled();
  await page.getByRole("button", { name: "Try again" }).click();
  expect(retry).toHaveBeenCalledOnce();

  zero.setDetails({ "maps.list": { type: "complete" } });
  await expect.element(edit).toBeEnabled();
});

test("Members who can add Tactics can edit and delete only the ones they added", async () => {
  zero.show({
    ...accessResults({ ownerId: "owner", permissions: ["tactic.read", "tactic.create"] }),
    "tactics.byId": { ...tactic, createdById: "someone" },
  });
  root.render(
    <InRouter>
      <AccessProvider userId="author">
        <TacticPage tacticId={tactic.id} />
      </AccessProvider>
    </InRouter>,
  );
  await expect.element(page.getByRole("heading", { name: "First round" })).toBeVisible();
  await expect.element(page.getByRole("button", { name: "Edit Tactic" })).not.toBeInTheDocument();
  await expect.element(page.getByRole("button", { name: "Delete Tactic" })).not.toBeInTheDocument();

  zero.show({ "tactics.byId": tactic });
  await expect.element(page.getByRole("button", { name: "Edit Tactic" })).toBeVisible();
  await expect.element(page.getByRole("button", { name: "Delete Tactic" })).toBeVisible();
});

const openTactic = async () => {
  root.render(
    <InRouter>
      <AsOwner>
        <TacticPage tacticId={tactic.id} />
      </AsOwner>
    </InRouter>,
  );
  await page.getByRole("button", { name: "Edit Tactic" }).click();
};

const saveTactic = page.getByRole("button", { name: "Save changes" });

test("a Grenade Lineup deleted while a Tactic is edited blocks saving until it is removed", async () => {
  await openTactic();
  await expect.element(saveTactic).toBeEnabled();

  zero.show({ "grenadeLineups.landingSpotsOfMap": [] });
  await expect
    .element(page.getByRole("alert"))
    .toHaveTextContent("Grenade Lineups you added were deleted. Remove them to save this Tactic.");
  await expect.element(saveTactic).toBeDisabled();

  await page.getByRole("button", { name: "Remove deleted Grenade Lineups" }).click();
  await expect.element(page.getByRole("alert")).not.toBeInTheDocument();
  await saveTactic.click();
  await expect.poll(() => zero.mutate.mock.calls.length).toBe(1);
  expect(zero.mutate).toHaveBeenCalledWith(
    expect.objectContaining({ args: expect.objectContaining({ grenadeLineupIds: [] }) }),
  );
});

test("a Radar deleted while a Tactic is edited blocks saving until its Drawings are removed", async () => {
  const roof = { id: "roof", name: "Roof", imageMediaId: mediaId(1) };
  const drawing = {
    _tag: "Text",
    radarId: "roof",
    color: "#ffffff",
    at: { x: 0.5, y: 0.5 },
    text: "Hold",
    size: 30,
  };
  zero.show({
    "maps.list": [{ ...mirage, radars: [roof] }],
    "tactics.byId": { ...tactic, drawings: [drawing] },
  });
  await openTactic();
  await expect.element(saveTactic).toBeEnabled();

  zero.show({ "maps.list": [mirage] });
  await expect
    .element(page.getByRole("alert"))
    .toHaveTextContent(
      "Some Drawings are on a Radar that was deleted. Remove them to save this Tactic.",
    );
  await expect.element(saveTactic).toBeDisabled();

  await page.getByRole("button", { name: "Remove Drawings on deleted Radars" }).click();
  await saveTactic.click();
  await expect.poll(() => zero.mutate.mock.calls.length).toBe(1);
  expect(zero.mutate).toHaveBeenCalledWith(
    expect.objectContaining({ args: expect.objectContaining({ drawings: [] }) }),
  );
});

test("cancelling a mention in a Tactic without a description leaves its Grenade Lineup out", async () => {
  await openTactic();
  await page.getByRole("textbox", { name: "Description" }).click();
  await userEvent.keyboard("@Short");
  await page.getByRole("option", { name: /Short smoke/ }).click();
  await expect.element(page.getByText("Mentioned")).toBeVisible();

  await page.getByRole("button", { name: "Cancel" }).click();
  await page.getByRole("button", { name: "Discard changes" }).click();
  await expect.element(page.getByRole("button", { name: /Window smoke/ })).toBeVisible();
  await expect.element(page.getByRole("button", { name: /Short smoke/ })).not.toBeInTheDocument();
});

test("cancelling an unchanged Tactic edit doesn't ask about changes", async () => {
  await openTactic();
  await expect.element(page.getByRole("heading", { name: "Edit First round" })).toBeVisible();
  await page.getByRole("button", { name: "Cancel" }).click();

  await expect.element(page.getByRole("button", { name: "Edit Tactic" })).toBeVisible();
});

test("leaving the page with a changed Tactic asks first", async () => {
  await openTactic();
  const name = page.getByRole("textbox", { name: "Name", exact: true });
  await name.fill("My name");
  const startPath = routerPath();

  goTo("/elsewhere");
  await page
    .getByRole("alertdialog", { name: "Discard changes?" })
    .getByRole("button", { name: "Keep editing" })
    .click();
  await expect.element(name).toHaveValue("My name");
  expect(routerPath()).toBe(startPath);
});

test("a Tactic save the Member stopped waiting for can't close their next edit", async () => {
  const { result, confirm } = heldMutation();
  zero.mutate.mockReturnValueOnce(result);
  await openTactic();
  const name = page.getByRole("textbox", { name: "Name", exact: true });
  await name.fill("My name");
  await saveTactic.click();
  await expect.poll(() => zero.mutate.mock.calls.length).toBe(1);

  await page.getByRole("button", { name: "Cancel" }).click();
  await page.getByRole("button", { name: "Stop saving" }).click();
  await page.getByRole("button", { name: "Edit Tactic" }).click();
  await name.fill("Another name");

  await confirm();
  await saveTactic.click();
  await expect.poll(() => zero.mutate.mock.calls.length).toBe(2);
  expect(zero.mutate).toHaveBeenLastCalledWith(
    expect.objectContaining({ args: expect.objectContaining({ name: "Another name" }) }),
  );
});

test("a failed Tactic save is forgotten once the Member cancels the edit", async () => {
  zero.mutate.mockReturnValueOnce(
    refusedMutation(Rejection.cases.CannotEditTactic.make({ tacticId: tactic.id })),
  );
  await openTactic();
  await page.getByRole("textbox", { name: "Name", exact: true }).fill("My name");
  await saveTactic.click();
  const failure = page.getByText(
    "You can't edit this Tactic. Ask the Owner to review your Permissions.",
  );
  await expect.element(failure).toBeVisible();

  await page.getByRole("button", { name: "Cancel" }).click();
  await page.getByRole("button", { name: "Discard changes" }).click();
  await expect.element(failure).not.toBeInTheDocument();
  await page.getByRole("button", { name: "Edit Tactic" }).click();
  await expect.element(saveTactic).toBeEnabled();
  await expect.element(failure).not.toBeInTheDocument();
});

test("Members who can't add Maps are told whom to ask before adding a Tactic", async () => {
  zero.show({
    ...accessResults({ ownerId: "owner", permissions: ["tactic.create"] }),
    "maps.list": [],
  });
  root.render(
    <InRouter>
      <AccessProvider userId="author">
        <NewTacticPage />
      </AccessProvider>
    </InRouter>,
  );

  await expect
    .element(page.getByText("There are no Maps yet. Ask a Member who can add Maps to add one."))
    .toBeVisible();
});

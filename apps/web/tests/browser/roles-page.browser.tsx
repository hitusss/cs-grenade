import type { MutatorResultDetails } from "@rocicorp/zero";

import { Option } from "effect";
import { useState } from "react";
import { beforeEach, expect, test, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { Rejection } from "@cs-grenade/sync";

import { RolesPage } from "@/features/roles/roles-page";
import { zero } from "./fake-zero";
import { goTo, InRouter, routerPath } from "./in-router";
import { roleNamed } from "./role-named";
import { createTestRoot } from "./test-root";
import { accessResults, AsOwner } from "./viewer";

import "@/styles.css";

vi.mock("@rocicorp/zero/react", () => import("./fake-zero"));

const root = createTestRoot();

function Roles() {
  const [selectedId, setSelectedId] = useState(Option.some("players"));

  return (
    <AsOwner>
      <RolesPage selectedId={selectedId} onSelect={setSelectedId} />
    </AsOwner>
  );
}

const showPlayersNamed = (name: string) => {
  zero.show({
    ...accessResults({ ownerId: "owner" }),
    "roles.list": [
      roleNamed({ id: "players", name, rank: 2 }),
      roleNamed({ id: "coaches", name: "Coaches", rank: 1 }),
    ],
  });
  root.render(
    <InRouter>
      <Roles />
    </InRouter>,
  );
};

const saveOptimistically = async (name: string) => {
  let settle = (_details: MutatorResultDetails) => {};
  const server = new Promise<MutatorResultDetails>((resolve) => {
    settle = resolve;
  });
  zero.mutate.mockReturnValueOnce({
    client: Promise.resolve({ type: "success" }),
    server,
  });
  await roleName.fill(name);
  await page.getByRole("button", { name: "Save changes" }).click();
  showPlayersNamed(name);
  await expect.element(unsavedChanges).not.toBeInTheDocument();

  return {
    confirm: () => settle({ type: "success" }),
    refuse: async () => {
      settle({
        type: "error",
        error: {
          type: "app",
          message: "",
          details: Rejection.cases.MissingRole.make({ roleId: "players" }),
        },
      });
      await expect
        .element(page.getByRole("alert"))
        .toHaveTextContent(
          "That Role no longer exists. Refresh the list and choose an existing Role.",
        );
      showPlayersNamed("Players");
    },
  };
};

const roleName = page.getByRole("textbox", { name: "Role name" });
const unsavedChanges = page.getByRole("region", { name: "Unsaved changes" });
const discardQuestion = page.getByRole("alertdialog", { name: "Discard changes?" });

beforeEach(() => showPlayersNamed("Players"));

test("a refused save keeps the Role edits so they can be saved again", async () => {
  const save = await saveOptimistically("Starters");
  await save.refuse();

  await expect.element(roleName).toHaveValue("Starters");
  await expect.element(unsavedChanges).toBeVisible();
  await expect.element(page.getByRole("button", { name: "Save changes" })).toBeEnabled();
});

test("a save refused after choosing another Role keeps the edits of the first Role", async () => {
  const save = await saveOptimistically("Starters");
  await page.getByRole("button", { name: "Coaches", exact: true }).click();
  await save.refuse();
  await expect.element(roleName).toHaveValue("Coaches");
  await expect.element(unsavedChanges).not.toBeInTheDocument();

  await page.getByRole("button", { name: "Players", exact: true }).click();
  await expect.element(roleName).toHaveValue("Starters");
  await expect.element(unsavedChanges).toBeVisible();
});

test("a confirmed save lets later changes by other Members show", async () => {
  const save = await saveOptimistically("Starters");
  save.confirm();

  await vi.waitFor(async () => {
    showPlayersNamed("Main team");
    await expect.element(roleName, { timeout: 100 }).toHaveValue("Main team");
  });
  await expect.element(unsavedChanges).not.toBeInTheDocument();
});

test("Role edits made while an earlier save is confirmed stay unsaved", async () => {
  const save = await saveOptimistically("Starters");
  const viewMaps = page.getByRole("switch", { name: "View Maps", exact: true });
  await viewMaps.click();
  save.confirm();

  await vi.waitFor(async () => {
    showPlayersNamed("Main team");
    await expect.element(roleName, { timeout: 100 }).toHaveValue("Main team");
  });
  await expect.element(viewMaps).toBeChecked();
  await expect.element(unsavedChanges).toBeVisible();
});

test("a missing name on one Role says so and never blocks saving another Role", async () => {
  const save = page.getByRole("button", { name: "Save changes" });
  await roleName.fill(" ");
  await expect
    .element(page.getByRole("alert"))
    .toHaveTextContent("The Role name is missing. Enter a name.");
  await expect.element(save).toBeDisabled();

  await page.getByRole("button", { name: "Coaches", exact: true }).click();
  await expect.element(page.getByRole("alert")).not.toBeInTheDocument();
  await roleName.fill("Head coaches");
  zero.mutate.mockClear();
  zero.mutate.mockReturnValueOnce({
    client: Promise.resolve({ type: "success" }),
    server: Promise.resolve({ type: "success" }),
  });
  await save.click();
  await expect.poll(() => zero.mutate.mock.calls.length).toBe(1);
  expect(zero.mutate).toHaveBeenCalledWith(
    expect.objectContaining({ args: { id: "coaches", name: "Head coaches" } }),
  );

  await page.getByRole("button", { name: "Players", exact: true }).click();
  await expect.element(page.getByRole("alert")).toBeVisible();
  await expect.element(save).toBeDisabled();

  await page.getByRole("button", { name: "Reset" }).click();
  await expect.element(roleName).toHaveValue("Players");
  await expect.element(page.getByRole("alert")).not.toBeInTheDocument();
  await expect.element(unsavedChanges).not.toBeInTheDocument();
});

const showCoachesOnly = () =>
  zero.show({ "roles.list": [roleNamed({ id: "coaches", name: "Coaches", rank: 1 })] });

test("a Role deleted by someone else while it is open says so", async () => {
  await expect.element(roleName).toHaveValue("Players");
  showCoachesOnly();

  await expect
    .element(page.getByRole("alert"))
    .toHaveTextContent(
      "The Role “Players” was deleted while you had it open. Choose another Role.",
    );

  await page.getByRole("button", { name: "Coaches", exact: true }).click();
  await expect.element(page.getByRole("alert")).not.toBeInTheDocument();
});

test("a Member who deletes a Role sees no warning about it", async () => {
  await page.getByRole("button", { name: "Delete Role" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete Role" }).click();
  showCoachesOnly();

  await expect.element(roleName).toHaveValue("Coaches");
  await expect.element(page.getByRole("alert")).not.toBeInTheDocument();
});

test("leaving Roles asks first while any Role has unsaved edits, even one not on screen", async () => {
  await roleName.fill("Starters");
  await page.getByRole("button", { name: "Coaches", exact: true }).click();
  await expect.element(roleName).toHaveValue("Coaches");
  const startPath = routerPath();

  goTo("/members");
  await discardQuestion.getByRole("button", { name: "Keep editing" }).click();
  expect(routerPath()).toBe(startPath);

  goTo("/members");
  await discardQuestion.getByRole("button", { name: "Discard changes" }).click();
  await expect.poll(routerPath).toBe("/members");
});

test("leaving Roles asks nothing once the edits are reset", async () => {
  await roleName.fill("Starters");
  await page.getByRole("button", { name: "Reset" }).click();
  await expect.element(unsavedChanges).not.toBeInTheDocument();

  goTo("/maps");
  await expect.poll(routerPath).toBe("/maps");
  await expect.element(discardQuestion).not.toBeInTheDocument();
});

test("leaving Roles asks nothing about a save confirmed after choosing another Role", async () => {
  const save = await saveOptimistically("Starters");
  await page.getByRole("button", { name: "Coaches", exact: true }).click();
  save.confirm();
  await expect.element(roleName).toHaveValue("Coaches");
  showPlayersNamed("Main team");
  await expect.element(page.getByRole("button", { name: "Main team", exact: true })).toBeVisible();

  goTo("/invites");
  await expect.poll(routerPath).toBe("/invites");
  await expect.element(discardQuestion).not.toBeInTheDocument();
});

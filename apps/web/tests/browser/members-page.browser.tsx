import type { Permission } from "@cs-grenade/contracts/access";

import { expect, test, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { mutators } from "@cs-grenade/sync";

import { AccessProvider } from "@/features/access/access-provider";
import { MembersPage } from "@/features/members/members-page";
import { zero } from "./fake-zero";
import { InRouter } from "./in-router";
import { roleNamed } from "./role-named";
import { createTestRoot } from "./test-root";
import { accessResults } from "./viewer";

import "@/styles.css";

vi.mock("@rocicorp/zero/react", () => import("./fake-zero"));

const root = createTestRoot();

const players = roleNamed({ id: "players", name: "Players", rank: 1 });
const coaches = roleNamed({ id: "coaches", name: "Coaches", rank: 2 });

const memberNamed = (
  name: string,
  memberRoles: ReadonlyArray<{ readonly role: unknown }> = [],
) => ({
  id: name.toLowerCase(),
  name,
  image: null,
  createdAt: null,
  memberRoles,
});

const openAs = (userId: string, permissions: ReadonlyArray<Permission> = []) => {
  zero.show({
    ...accessResults({ ownerId: "olive", permissions, rank: 3 }),
    "members.list": [memberNamed("Olive"), memberNamed("Sam", [{ role: players }])],
    "roles.list": [coaches, players],
  });
  root.render(
    <InRouter>
      <AccessProvider userId={userId}>
        <MembersPage />
      </AccessProvider>
    </InRouter>,
  );
};

const sam = page.getByRole("listitem", { name: "Sam" });
const giveRole = sam.getByRole("button", { name: "Give Sam a Role" });
const takePlayers = sam.getByRole("button", { name: "Take Players from Sam" });
const moreForSam = sam.getByRole("button", { name: "More for Sam" });
const removal = page.getByRole("alertdialog", { name: "Remove Sam?" });
const transfer = page.getByRole("alertdialog", { name: "Make Sam the Owner?" });

test("a Member is given the chosen Role", async () => {
  openAs("viewer", ["member.update"]);
  await giveRole.click();
  await page.getByRole("button", { name: "Coaches" }).click();

  expect(zero.mutate).toHaveBeenCalledExactlyOnceWith(
    mutators.members.addRole({ userId: "sam", roleId: "coaches" }),
  );
});

test("a Role is taken from the Member it's shown on", async () => {
  openAs("viewer", ["member.update"]);
  await takePlayers.click();

  expect(zero.mutate).toHaveBeenCalledExactlyOnceWith(
    mutators.members.removeRole({ userId: "sam", roleId: "players" }),
  );
});

test("removing a Member asks first", async () => {
  openAs("viewer", ["member.delete"]);
  await moreForSam.click();
  await page.getByRole("menuitem", { name: "Remove Member" }).click();
  await expect.element(removal).toBeVisible();
  expect(zero.mutate).not.toHaveBeenCalled();

  await removal.getByRole("button", { name: "Remove Member" }).click();
  expect(zero.mutate).toHaveBeenCalledExactlyOnceWith(mutators.members.remove({ userId: "sam" }));
});

test("an Ownership Transfer asks first", async () => {
  openAs("olive");
  await moreForSam.click();
  await page.getByRole("menuitem", { name: "Transfer ownership" }).click();
  await expect.element(transfer).toBeVisible();
  expect(zero.mutate).not.toHaveBeenCalled();

  await transfer.getByRole("button", { name: "Transfer ownership" }).click();
  expect(zero.mutate).toHaveBeenCalledExactlyOnceWith(
    mutators.ownership.transfer({ userId: "sam" }),
  );
});

test("Members who can only view others aren't offered to change them", async () => {
  openAs("viewer", ["member.read", "role.read"]);
  await expect.element(sam).toBeVisible();

  await expect.element(giveRole).not.toBeInTheDocument();
  await expect.element(takePlayers).not.toBeInTheDocument();
  await expect.element(moreForSam).not.toBeInTheDocument();
});

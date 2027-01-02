import type { Permission } from "@cs-grenade/contracts/access";

import { Array } from "effect";
import { beforeEach, expect, test, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { Rejection } from "@cs-grenade/sync";

import { AccessProvider } from "@/features/access/access-provider";
import { InvitesPage } from "@/features/invites/invites-page";
import { refusedMutation, zero } from "./fake-zero";
import { createTestRoot } from "./test-root";
import { accessResults } from "./viewer";

import "@/styles.css";

const roleWith = ({
  id,
  rank,
  permissions,
}: {
  readonly id: string;
  readonly rank: number;
  readonly permissions: ReadonlyArray<Permission>;
}) => ({
  id,
  name: id,
  color: null,
  rank,
  rolePermissions: Array.map(permissions, (permission) => ({ roleId: id, permission })),
});

const everyone = roleWith({ id: "everyone", rank: 0, permissions: [] });
const player = roleWith({ id: "player", rank: 1, permissions: ["map.read"] });

const inviter = roleWith({
  id: "inviter",
  rank: 2,
  permissions: ["invite.create", "member.update", "map.read"],
});

const inviteBy = (
  createdById: string,
  { expiresAt = null }: { readonly expiresAt?: number | null } = {},
) => ({
  id: `by-${createdById}`,
  createdById,
  createdBy: { name: "Ivy" },
  createdAt: null,
  expiresAt,
  inviteRoles: [{ role: player }],
});

const memberHolding = (...roleIds: ReadonlyArray<string>) => ({
  id: "ivy",
  memberRoles: Array.map(roleIds, (roleId) => ({ roleId })),
});

vi.mock("@rocicorp/zero/react", () => import("./fake-zero"));

const root = createTestRoot();

const showAccess = (access: {
  readonly ownerId: string;
  readonly permissions?: ReadonlyArray<Permission>;
}) => zero.show(accessResults({ ...access, rank: 3 }));

const open = () =>
  root.render(
    <AccessProvider userId="viewer">
      <InvitesPage />
    </AccessProvider>,
  );

beforeEach(() => {
  showAccess({ ownerId: "viewer" });
  zero.show({
    "invites.list": [inviteBy("ivy")],
    "roles.list": [inviter, player, everyone],
    "members.list": [memberHolding("inviter")],
  });
});

const notWorking = page.getByText("Not working");
const neverExpires = page.getByText("Never expires");

test("an Invite its creator can still give is shown with its expiry only", async () => {
  open();
  await expect.element(neverExpires).toBeVisible();
  await expect.element(notWorking).not.toBeInTheDocument();
});

test("an Invite stops working when its creator loses the Role that let them create Invites", async () => {
  zero.show({ "members.list": [memberHolding()] });
  open();
  await expect.element(notWorking).toBeVisible();
  await expect
    .element(
      page.getByText(
        "This link doesn't work because Ivy can't create Invites now. Review the Roles of Ivy to make it work again.",
      ),
    )
    .toBeVisible();
  await expect.element(page.getByRole("button", { name: "Revoke" })).toBeVisible();
});

test("an Invite stops working when its Role gains a Permission its creator lacks", async () => {
  zero.show({
    "roles.list": [
      inviter,
      roleWith({ id: "player", rank: 1, permissions: ["map.read", "map.delete"] }),
      everyone,
    ],
  });
  open();
  await expect
    .element(page.getByText(/This link doesn't work because Ivy can't give its Roles now\./))
    .toBeVisible();
});

test("Permissions that @everyone grants keep an Invite working", async () => {
  zero.show({ "members.list": [memberHolding()] });
  zero.show({
    "roles.list": [player, roleWith({ id: "everyone", rank: 0, permissions: ["invite.create"] })],
  });
  zero.show({ "invites.list": [{ ...inviteBy("ivy"), inviteRoles: [] }] });
  open();
  await expect.element(neverExpires).toBeVisible();
  await expect.element(notWorking).not.toBeInTheDocument();
});

test("an expired Invite says Expired even when its creator lost their Permissions", async () => {
  zero.show({ "members.list": [memberHolding()] });
  zero.show({ "invites.list": [inviteBy("ivy", { expiresAt: 1 })] });
  open();
  await expect.element(page.getByText("Expired", { exact: true })).toBeVisible();
  await expect.element(notWorking).not.toBeInTheDocument();
});

test("an Invite is not called broken while its creator's Roles load or can't be viewed", async () => {
  zero.show({ "members.list": [memberHolding()] });
  zero.setDetails({ "members.list": { type: "unknown" } });
  open();
  await expect.element(neverExpires).toBeVisible();
  await expect.element(notWorking).not.toBeInTheDocument();

  showAccess({ ownerId: "owner", permissions: ["invite.read"] });
  zero.setDetails({ "members.list": { type: "complete" } });
  await expect.element(neverExpires).toBeVisible();
  await expect.element(notWorking).not.toBeInTheDocument();
});

test("Members see that their own Invite stopped working without viewing Roles or Members", async () => {
  showAccess({ ownerId: "owner", permissions: ["invite.create"] });
  zero.show({ "invites.list": [inviteBy("viewer")] });
  open();
  await expect.element(notWorking).toBeVisible();
});

const revoke = page.getByRole("button", { name: "Revoke" });

test("revoking a working Invite asks first, because its link can't be restored", async () => {
  open();
  await revoke.click();
  const dialog = page.getByRole("alertdialog");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  expect(zero.mutate).not.toHaveBeenCalled();

  await revoke.click();
  await dialog.getByRole("button", { name: "Revoke Invite" }).click();
  expect(zero.mutate).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ args: { id: "by-ivy" } }),
  );
});

test("an expired Invite is deleted at once", async () => {
  zero.show({ "invites.list": [inviteBy("ivy", { expiresAt: 1 })] });
  open();
  await page.getByRole("button", { name: "Delete" }).click();
  expect(zero.mutate).toHaveBeenCalledOnce();
});

test("a refused Invite is explained in its dialog only", async () => {
  zero.mutate.mockReturnValueOnce(
    refusedMutation(Rejection.cases.CannotCreateInvite.make({ inviteId: "refused" })),
  );
  open();
  await page.getByRole("button", { name: "Create Invite" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Create Invite" }).click();
  await expect.element(dialog.getByRole("alert")).toBeVisible();

  await dialog.getByRole("button", { name: "Close" }).click();
  await expect.element(dialog).not.toBeInTheDocument();
  expect(page.getByRole("alert").elements()).toHaveLength(0);
});

test("Members who created an Invite need Revoke Invites to revoke it", async () => {
  showAccess({ ownerId: "owner", permissions: ["invite.create"] });
  zero.show({ "invites.list": [inviteBy("viewer")] });
  open();
  await expect.element(page.getByRole("listitem")).toBeVisible();
  await expect.element(revoke).not.toBeInTheDocument();

  showAccess({ ownerId: "owner", permissions: ["invite.create", "invite.delete"] });
  await expect.element(revoke).toBeVisible();
});

test("Members who created an Invite can't open Invites without View Invites", async () => {
  showAccess({ ownerId: "owner" });
  zero.show({ "invites.list": [inviteBy("viewer")] });
  open();
  await expect.element(page.getByText("Access restricted")).toBeVisible();
});

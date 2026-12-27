import type { Permission } from "@cs-grenade/contracts/access";

import { Array, Option } from "effect";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { resolveAccess } from "@cs-grenade/sync";

import { InvitesPage } from "@/features/invites/invites-page";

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
  { expiresAt = null }: { expiresAt?: number | null } = {},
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

const shown = vi.hoisted(() => ({
  results: {} as globalThis.Record<string, unknown>,
  loading: new Set<string>(),
  viewer: { ownerID: "viewer", permissions: [] as Permission[] },
}));

vi.mock("@rocicorp/zero/react", () => ({
  useZero: () => ({ mutate: vi.fn() }),
  useQuery: (request: false | { query: { queryName: string } }) => {
    if (!request) {
      return [undefined, { type: "unknown" }];
    }

    const { queryName } = request.query;

    return [
      shown.results[queryName],
      { type: shown.loading.has(queryName) ? "unknown" : "complete" },
    ];
  },
}));

vi.mock("@/features/access/access-provider", () => ({
  useOwnerID: () => Option.some(shown.viewer.ownerID),
  useAccess: () =>
    resolveAccess({
      userID: "viewer",
      ownerID: Option.some(shown.viewer.ownerID),
      roles: [{ id: "viewers", rank: 3, permissions: shown.viewer.permissions }],
    }),
}));

const root = createRoot(document.body.appendChild(document.createElement("div")));

beforeEach(() => {
  shown.viewer = { ownerID: "viewer", permissions: [] };
  shown.loading.clear();
  shown.results = {
    "invites.list": [inviteBy("ivy")],
    "roles.list": [inviter, player, everyone],
    "members.list": [memberHolding("inviter")],
  };
});
afterEach(() => root.render(null));

const notWorking = page.getByText("Not working");
const neverExpires = page.getByText("Never expires");

test("an Invite its creator can still give is shown with its expiry only", async () => {
  root.render(<InvitesPage />);
  await expect.element(neverExpires).toBeVisible();
  await expect.element(notWorking).not.toBeInTheDocument();
});

test("an Invite stops working when its creator loses the Role that let them create Invites", async () => {
  shown.results["members.list"] = [memberHolding()];
  root.render(<InvitesPage />);
  await expect.element(notWorking).toBeVisible();
  await expect
    .element(
      page.getByText(
        "This link does not work because Ivy cannot create Invites now. Review the Roles of Ivy to make it work again.",
      ),
    )
    .toBeVisible();
  await expect.element(page.getByRole("button", { name: "Revoke" })).toBeVisible();
});

test("an Invite stops working when its Role gains a Permission its creator lacks", async () => {
  shown.results["roles.list"] = [
    inviter,
    roleWith({ id: "player", rank: 1, permissions: ["map.read", "map.delete"] }),
    everyone,
  ];
  root.render(<InvitesPage />);
  await expect
    .element(page.getByText(/This link does not work because Ivy cannot give its Roles now\./))
    .toBeVisible();
});

test("Permissions that @everyone grants keep an Invite working", async () => {
  shown.results["members.list"] = [memberHolding()];
  shown.results["roles.list"] = [
    player,
    roleWith({ id: "everyone", rank: 0, permissions: ["invite.create"] }),
  ];
  shown.results["invites.list"] = [{ ...inviteBy("ivy"), inviteRoles: [] }];
  root.render(<InvitesPage />);
  await expect.element(neverExpires).toBeVisible();
  await expect.element(notWorking).not.toBeInTheDocument();
});

test("an expired Invite says Expired even when its creator lost their Permissions", async () => {
  shown.results["members.list"] = [memberHolding()];
  shown.results["invites.list"] = [inviteBy("ivy", { expiresAt: 1 })];
  root.render(<InvitesPage />);
  await expect.element(page.getByText("Expired", { exact: true })).toBeVisible();
  await expect.element(notWorking).not.toBeInTheDocument();
});

test("an Invite is not called broken while its creator's Roles load or can't be viewed", async () => {
  shown.results["members.list"] = [memberHolding()];
  shown.loading.add("members.list");
  root.render(<InvitesPage />);
  await expect.element(neverExpires).toBeVisible();
  await expect.element(notWorking).not.toBeInTheDocument();

  root.render(null);
  shown.loading.clear();
  shown.viewer = { ownerID: "owner", permissions: ["invite.read"] };
  root.render(<InvitesPage />);
  await expect.element(neverExpires).toBeVisible();
  await expect.element(notWorking).not.toBeInTheDocument();
});

test("Members see that their own Invite stopped working without viewing Roles or Members", async () => {
  shown.viewer = { ownerID: "owner", permissions: ["invite.create"] };
  shown.results["invites.list"] = [inviteBy("viewer")];
  root.render(<InvitesPage />);
  await expect.element(notWorking).toBeVisible();
});

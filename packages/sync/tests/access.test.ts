import { describe, expect, test } from "vite-plus/test";

import { everyoneRoleId, permissions, RoleId } from "@cs-grenade/contracts/access";

import {
  canGiveRole,
  canGiveRoleByInvite,
  canTakeRole,
  canChangePermissions,
  canDeleteRole,
  canEditRole,
  canRemoveMember,
  permissionsOf,
  reorderRoles,
  resolveAccess,
  type RoleGrant,
} from "../src/access/access.ts";

const order = (...ids: string[]) => ids.map((id) => RoleId.make(id));
const everyone: RoleGrant = { id: everyoneRoleId, rank: 0, permissions: [] };
const admin: RoleGrant = { id: "admin", rank: 3, permissions: ["administrator"] };
const moderator: RoleGrant = {
  id: "moderator",
  rank: 2,
  permissions: ["member.update", "role.update"],
};
const player: RoleGrant = { id: "player", rank: 1, permissions: [] };
const roles = [admin, moderator, player];

const member = (userID: string, ...memberRoles: ReadonlyArray<RoleGrant>) =>
  resolveAccess({ userID, ownerID: "owner", roles: [everyone, ...memberRoles] });

const rankOfMember = (userID: string, ...memberRoles: ReadonlyArray<RoleGrant>) => {
  const access = member(userID, ...memberRoles);
  return { userID, isOwner: access.isOwner, rank: access.rank };
};

const owner = resolveAccess({ userID: "owner", ownerID: "owner", roles: [everyone] });
const ownerRank = { userID: "owner", isOwner: true, rank: owner.rank };

describe("resolving Access", () => {
  test("the Owner holds every Permission and outranks every Role", () => {
    expect([...owner.permissions].sort()).toEqual([...permissions].sort());
    expect(owner.rank).toBe(Number.POSITIVE_INFINITY);
  });

  test("Administrator grants every Permission but keeps the Member's rank", () => {
    const access = member("ada", admin);
    expect([...access.permissions].sort()).toEqual([...permissions].sort());
    expect(access.isOwner).toBe(false);
    expect(access.rank).toBe(3);
  });

  test("Members combine their Roles' Permissions with @everyone's and what those imply", () => {
    const access = resolveAccess({
      userID: "mo",
      ownerID: "owner",
      roles: [{ ...everyone, permissions: ["invite.create"] }, moderator],
    });
    expect([...access.permissions].sort()).toEqual(
      ["invite.create", "member.read", "member.update", "role.read", "role.update"].sort(),
    );
  });

  test("what a Permission implies brings what that implies too", () => {
    const author: RoleGrant = { id: "author", rank: 1, permissions: ["grenadeLineup.create"] };
    expect([...member("al", author).permissions].sort()).toEqual(
      ["grenadeLineup.create", "grenadeLineup.read", "map.read"].sort(),
    );
  });

  test("stored Permissions this version doesn't know are dropped when read", () => {
    const rolePermissions = [{ permission: "grenade.fly" }, { permission: "member.read" }];
    expect(permissionsOf({ rolePermissions })).toEqual(["member.read"]);
  });

  test("a Member with only @everyone ranks 0", () => {
    expect(member("x").rank).toBe(0);
  });
});

describe("Role hierarchy", () => {
  test("Members edit and delete only Roles below their highest Role", () => {
    const access = member("mo", moderator);
    expect(canEditRole(access, player)).toBe(true);
    expect(canEditRole(access, everyone)).toBe(true);
    expect(canEditRole(access, moderator)).toBe(false);
    expect(canEditRole(access, admin)).toBe(false);

    const deleter = member("del", { id: "deleter", rank: 2, permissions: ["role.delete"] });
    expect(canDeleteRole(deleter, player)).toBe(true);
    expect(canDeleteRole(deleter, everyone)).toBe(false);
    expect(canDeleteRole(deleter, admin)).toBe(false);
  });

  test("Administrators still can't edit Roles at or above their own", () => {
    const access = member("ada", admin);
    expect(canEditRole(access, admin)).toBe(false);
    expect(canEditRole(owner, admin)).toBe(true);
  });

  test("Members change only Permissions they hold", () => {
    const access = member("mo", moderator);
    expect(canChangePermissions(access, [], ["member.update"])).toBe(true);
    expect(canChangePermissions(access, [], ["administrator"])).toBe(false);
    expect(canChangePermissions(access, ["role.delete"], ["role.delete", "role.update"])).toBe(
      true,
    );
    expect(canChangePermissions(access, ["role.delete"], [])).toBe(false);
  });
});

describe("managing Members", () => {
  test("Roles below the actor's highest go to Members below them, or to themselves", () => {
    const access = member("mo", moderator);
    expect(canTakeRole(access, rankOfMember("pat", player), player)).toBe(true);
    expect(canTakeRole(access, rankOfMember("mo", moderator), player)).toBe(true);
    expect(canTakeRole(access, rankOfMember("mia", moderator), player)).toBe(false);
    expect(canTakeRole(access, rankOfMember("pat", player), moderator)).toBe(false);
    expect(canTakeRole(access, rankOfMember("pat", player), everyone)).toBe(false);
    expect(canTakeRole(access, ownerRank, player)).toBe(false);
  });

  test("Members give only Roles whose Permissions they hold, so they can't promote themselves", () => {
    const access = member("mo", moderator);
    const strong: RoleGrant = { id: "strong", rank: 1, permissions: ["administrator"] };
    const weak: RoleGrant = { id: "weak", rank: 1, permissions: ["member.read"] };
    expect(canGiveRole(access, rankOfMember("mo", moderator), strong)).toBe(false);
    expect(canGiveRole(access, rankOfMember("pat", player), strong)).toBe(false);
    expect(canGiveRole(access, rankOfMember("pat", player), weak)).toBe(true);
  });

  test("taking a Role away depends on rank alone, since it only lowers access", () => {
    const access = member("mo", moderator);
    const strong: RoleGrant = { id: "strong", rank: 1, permissions: ["administrator"] };
    expect(canTakeRole(access, rankOfMember("pat", player), strong)).toBe(true);
  });

  test("Invites carry only Roles the creator could give", () => {
    const access = member("mo", moderator);
    expect(canGiveRoleByInvite(access, player)).toBe(true);
    expect(canGiveRoleByInvite(access, { ...player, permissions: ["role.delete"] })).toBe(false);
    expect(canGiveRoleByInvite(access, everyone)).toBe(false);
    expect(canGiveRoleByInvite(access, moderator)).toBe(false);
    expect(canGiveRoleByInvite(member("x", { ...player, rank: 5 }), player)).toBe(false);
  });

  test("nobody removes the Owner or themselves", () => {
    const access = member("ada", admin);
    expect(canRemoveMember(access, rankOfMember("pat", player))).toBe(true);
    expect(canRemoveMember(access, rankOfMember("ada", admin))).toBe(false);
    expect(canRemoveMember(access, rankOfMember("ann", admin))).toBe(false);
    expect(canRemoveMember(access, ownerRank)).toBe(false);
    expect(canRemoveMember(owner, rankOfMember("ada", admin))).toBe(true);
  });

  test("without the Permission nothing is allowed", () => {
    const access = member("pat", { id: "top", rank: 9, permissions: [] });
    expect(canTakeRole(access, rankOfMember("x"), player)).toBe(false);
    expect(canRemoveMember(access, rankOfMember("x"))).toBe(false);
  });
});

describe("reordering Roles", () => {
  test("Members move Roles only below their highest Role", () => {
    const access = member("mo", { ...moderator, id: "mod2", rank: 3 });
    const current = [
      { id: "mod2", rank: 3 },
      { id: "a", rank: 2 },
      { id: "b", rank: 1 },
    ];
    expect(reorderRoles(access, current, order("mod2", "b", "a"))).toEqual({
      _tag: "Reordered",
      ranks: [
        { id: "mod2", rank: 3 },
        { id: "b", rank: 2 },
        { id: "a", rank: 1 },
      ],
    });
    expect(reorderRoles(access, current, order("b", "mod2", "a"))).toEqual({
      _tag: "MovesHigherRole",
    });
  });

  test("Members without Edit Roles reorder nothing", () => {
    const current = roles.map(({ id, rank }) => ({ id, rank }));
    expect(
      reorderRoles(member("pat", player), current, order("admin", "moderator", "player")),
    ).toEqual({
      _tag: "NotAllowed",
    });
  });

  test("the order must list exactly the current Roles", () => {
    const current = roles.map(({ id, rank }) => ({ id, rank }));
    const outOfDate = { _tag: "OutOfDate" };
    expect(reorderRoles(owner, current, order("admin", "moderator"))).toEqual(outOfDate);
    expect(reorderRoles(owner, current, order("admin", "moderator", "x"))).toEqual(outOfDate);
    expect(reorderRoles(owner, current, order("admin", "admin", "player"))).toEqual(outOfDate);
    expect(reorderRoles(owner, current, order("player", "admin", "moderator"))).toEqual({
      _tag: "Reordered",
      ranks: [
        { id: "player", rank: 3 },
        { id: "admin", rank: 2 },
        { id: "moderator", rank: 1 },
      ],
    });
  });
});

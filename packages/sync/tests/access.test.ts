import { Array, Option, Order } from "effect";
import { describe, expect, test } from "vite-plus/test";

import { permissions } from "@cs-grenade/contracts/access";

import {
  permissionsImplying,
  permissionsOf,
  resolveAccess,
  type RoleGrant,
} from "../src/access/access.ts";
import { canGiveRoleByInvite, InviteBlock, inviteBlock } from "../src/invites/invite-block.ts";
import { canRemoveMember } from "../src/members/member-removal.ts";
import { canGiveRole, canTakeRole } from "../src/members/role-assignment.ts";
import { canChangePermissions, canDeleteRole, canEditRole } from "../src/roles/can-change-role.ts";
import { admin, everyone, member, moderator, owner, player } from "./access-fixtures.ts";

const rankOfMember = (userId: string, ...memberRoles: ReadonlyArray<RoleGrant>) => {
  const access = member(userId, ...memberRoles);
  return { userId, isOwner: access.isOwner, rank: access.rank };
};

const ownerRank = { userId: "owner", isOwner: true, rank: owner.rank };

describe("resolving Access", () => {
  test("the Owner holds every Permission and outranks every Role", () => {
    expect(Array.sort(owner.permissions, Order.String)).toEqual(
      Array.sort(permissions, Order.String),
    );
    expect(owner.rank).toBe(globalThis.Number.POSITIVE_INFINITY);
  });

  test("Administrator grants every Permission but keeps the Member's rank", () => {
    const access = member("ada", admin);
    expect(Array.sort(access.permissions, Order.String)).toEqual(
      Array.sort(permissions, Order.String),
    );
    expect(access.isOwner).toBe(false);
    expect(access.rank).toBe(3);
  });

  test("Members combine their Roles' Permissions with @everyone's and what those imply", () => {
    const access = resolveAccess({
      userId: "mo",
      ownerId: Option.some("owner"),
      roles: [{ ...everyone, permissions: ["invite.create"] }, moderator],
    });
    expect(Array.sort(access.permissions, Order.String)).toEqual([
      "invite.create",
      "invite.read",
      "member.read",
      "member.update",
      "role.read",
      "role.update",
    ]);
  });

  test("what a Permission implies brings what that implies too", () => {
    const author: RoleGrant = { id: "author", rank: 1, permissions: ["grenadeLineup.create"] };
    expect(Array.sort(member("al", author).permissions, Order.String)).toEqual([
      "grenadeLineup.create",
      "grenadeLineup.read",
      "map.read",
    ]);
  });

  test("Members who can add, edit or delete something can also view it", () => {
    const changes = Array.filter(
      permissions,
      (permission) => permission !== "administrator" && !permission.endsWith(".read"),
    );
    const withoutView = Array.filter(changes, (permission) => {
      const [subject] = permission.split(".");
      const access = member("al", { id: "only", rank: 1, permissions: [permission] });

      return !Array.some([...access.permissions], (held) => held === `${subject}.read`);
    });

    expect(withoutView).toEqual([]);
  });

  test("a Permission names the ones that directly imply it, whether granted or implied", () => {
    expect(permissionsImplying("map.read", ["tactic.read"])).toEqual(["grenadeLineup.read"]);
    expect(permissionsImplying("map.read", ["map.update", "map.delete"])).toEqual([
      "map.update",
      "map.delete",
    ]);
    expect(permissionsImplying("map.read", ["map.read"])).toEqual([]);
  });

  test("Administrator implies every Permission but itself", () => {
    expect(permissionsImplying("map.read", ["administrator", "map.update"])).toEqual([
      "administrator",
    ]);
    expect(permissionsImplying("administrator", ["administrator"])).toEqual([]);
  });

  test("stored Permissions this version doesn't know are dropped when read", () => {
    const rolePermissions = [{ permission: "grenade.fly" }, { permission: "member.read" }];
    expect(permissionsOf({ rolePermissions })).toEqual(["member.read"]);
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
    expect(canChangePermissions(access, { before: [], after: ["member.update"] })).toBe(true);
    expect(canChangePermissions(access, { before: [], after: ["administrator"] })).toBe(false);
    expect(
      canChangePermissions(access, {
        before: ["role.delete"],
        after: ["role.delete", "role.update"],
      }),
    ).toBe(true);
    expect(canChangePermissions(access, { before: ["role.delete"], after: [] })).toBe(false);
  });
});

describe("managing Members", () => {
  test("Roles below the actor's highest go to Members below them, or to themselves", () => {
    const access = member("mo", moderator);
    expect(canTakeRole(access, { member: rankOfMember("pat", player), role: player })).toBe(true);
    expect(canTakeRole(access, { member: rankOfMember("mo", moderator), role: player })).toBe(true);
    expect(canTakeRole(access, { member: rankOfMember("mia", moderator), role: player })).toBe(
      false,
    );
    expect(canTakeRole(access, { member: rankOfMember("pat", player), role: moderator })).toBe(
      false,
    );
    expect(canTakeRole(access, { member: rankOfMember("pat", player), role: everyone })).toBe(
      false,
    );
    expect(canTakeRole(access, { member: ownerRank, role: player })).toBe(false);
  });

  test("Members give only Roles whose Permissions they hold, so they can't promote themselves", () => {
    const access = member("mo", moderator);
    const strong: RoleGrant = { id: "strong", rank: 1, permissions: ["administrator"] };
    const weak: RoleGrant = { id: "weak", rank: 1, permissions: ["member.read"] };
    expect(canGiveRole(access, { member: rankOfMember("mo", moderator), role: strong })).toBe(
      false,
    );
    expect(canGiveRole(access, { member: rankOfMember("pat", player), role: strong })).toBe(false);
    expect(canGiveRole(access, { member: rankOfMember("pat", player), role: weak })).toBe(true);
  });

  test("taking a Role away depends on rank alone, since it only lowers access", () => {
    const access = member("mo", moderator);
    const strong: RoleGrant = { id: "strong", rank: 1, permissions: ["administrator"] };
    expect(canTakeRole(access, { member: rankOfMember("pat", player), role: strong })).toBe(true);
  });

  test("Invites carry only Roles the creator could give", () => {
    const access = member("mo", moderator);
    expect(canGiveRoleByInvite(access, player)).toBe(true);
    expect(canGiveRoleByInvite(access, { ...player, permissions: ["role.delete"] })).toBe(false);
    expect(canGiveRoleByInvite(access, everyone)).toBe(false);
    expect(canGiveRoleByInvite(access, moderator)).toBe(false);
    expect(canGiveRoleByInvite(member("x", { ...player, rank: 5 }), player)).toBe(false);
  });

  test("an Invite stops working when its creator can't create Invites or give its Roles", () => {
    const inviter: RoleGrant = { id: "inviter", rank: 2, permissions: ["invite.create"] };
    const cannotCreate = Option.some(InviteBlock.cases.CannotCreateInvites.make({}));
    const cannotGive = Option.some(InviteBlock.cases.CannotGiveRoles.make({}));
    expect(inviteBlock(member("mo", moderator), [])).toEqual(cannotCreate);
    expect(inviteBlock(member("ivy", inviter), [])).toEqual(Option.none());
    expect(inviteBlock(member("ivy", inviter), [player])).toEqual(cannotGive);
    expect(inviteBlock(member("ivy", inviter, moderator), [player])).toEqual(Option.none());
    expect(inviteBlock(member("ivy", inviter, moderator), [player, admin])).toEqual(cannotGive);
    expect(inviteBlock(owner, [admin])).toEqual(Option.none());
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
    expect(canTakeRole(access, { member: rankOfMember("x"), role: player })).toBe(false);
    expect(canRemoveMember(access, rankOfMember("x"))).toBe(false);
  });
});

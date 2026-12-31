import { Array, Result } from "effect";
import { describe, expect, test } from "vite-plus/test";

import { RoleId } from "@cs-grenade/contracts/access";

import { Rejection } from "../src/rejection.ts";
import { reorderRoles } from "../src/roles/reorder-roles.ts";
import { admin, member, moderator, owner, player } from "./access-fixtures.ts";

const order = (...ids: string[]) => Array.map(ids, (id) => RoleId.make(id));

const roles = [admin, moderator, player];

describe("reordering Roles", () => {
  test("Members move Roles only below their highest Role", () => {
    const access = member("mo", { ...moderator, id: "mod2", rank: 3 });
    const current = [
      { id: "mod2", rank: 3 },
      { id: "a", rank: 2 },
      { id: "b", rank: 1 },
    ];
    expect(reorderRoles(access, { current, order: order("mod2", "b", "a") })).toEqual(
      Result.succeed([
        { id: RoleId.make("mod2"), rank: 3 },
        { id: RoleId.make("b"), rank: 2 },
        { id: RoleId.make("a"), rank: 1 },
      ]),
    );
    expect(reorderRoles(access, { current, order: order("b", "mod2", "a") })).toEqual(
      Result.fail(Rejection.cases.RoleTooHighToMove.make({})),
    );
  });

  test("the order must list exactly the current Roles", () => {
    const current = Array.map(roles, ({ id, rank }) => ({ id, rank }));
    const outOfDate = Result.fail(Rejection.cases.StaleRoles.make({}));
    expect(reorderRoles(owner, { current, order: order("admin", "moderator") })).toEqual(outOfDate);
    expect(reorderRoles(owner, { current, order: order("admin", "moderator", "x") })).toEqual(
      outOfDate,
    );
    expect(reorderRoles(owner, { current, order: order("admin", "admin", "player") })).toEqual(
      outOfDate,
    );
    expect(reorderRoles(owner, { current, order: order("player", "admin", "moderator") })).toEqual(
      Result.succeed([
        { id: RoleId.make("player"), rank: 3 },
        { id: RoleId.make("admin"), rank: 2 },
        { id: RoleId.make("moderator"), rank: 1 },
      ]),
    );
  });
});

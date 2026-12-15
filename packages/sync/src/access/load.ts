import type { HumanReadable, Query } from "@rocicorp/zero";
import type { SyncSchema } from "../schema.ts";

import * as Effect from "effect/Effect";

import { everyoneRoleId } from "@cs-grenade/contracts/access";

import { query } from "../errors.ts";
import { zql } from "../schema.ts";
import { permissionsOf, rankOf, resolveAccess } from "./access.ts";

export interface QueryRunner {
  run<TTable extends Extract<keyof SyncSchema["tables"], string>, TReturn>(
    query: Query<TTable, SyncSchema, TReturn>,
  ): Promise<HumanReadable<TReturn>>;
}

export const instanceQuery = zql.instance.where("id", "instance").one();

export const rolesOfMember = (userID: string) =>
  zql.role
    .where((role) =>
      role.or(
        role.cmp("id", everyoneRoleId),
        role.exists("memberRoles", (memberRole) => memberRole.where("userId", userID)),
      ),
    )
    .related("rolePermissions");

export const loadAccess = Effect.fn("Access.load")(function* (db: QueryRunner, userID: string) {
  const member = yield* query("Access.member", () => db.run(zql.user.where("id", userID).one()));
  if (member === undefined) return resolveAccess({ userID, ownerID: undefined, roles: [] });
  const instance = yield* query("Access.owner", () => db.run(instanceQuery));
  const roles = yield* query("Access.roles", () => db.run(rolesOfMember(userID)));
  return resolveAccess({
    userID,
    ownerID: instance?.ownerId,
    roles: roles.map((role) => ({ ...role, permissions: permissionsOf(role) })),
  });
});

export const loadMemberRank = Effect.fn("Access.loadMemberRank")(function* (
  db: QueryRunner,
  userID: string,
) {
  const instance = yield* query("Access.owner", () => db.run(instanceQuery));
  const member = yield* query("Access.memberRoles", () =>
    db.run(
      zql.user
        .where("id", userID)
        .related("memberRoles", (memberRole) => memberRole.related("role"))
        .one(),
    ),
  );
  if (member === undefined) return undefined;
  const isOwner = instance?.ownerId === userID;
  return {
    userID,
    isOwner,
    rank: isOwner
      ? Number.POSITIVE_INFINITY
      : rankOf(member.memberRoles.flatMap((memberRole) => memberRole.role ?? [])),
  };
});

import type { HumanReadable, Query } from "@rocicorp/zero";
import type { SyncSchema, TableName } from "../schema.ts";

import { Array, Option, Effect, Schema } from "effect";

import { everyoneRoleId, instanceId } from "@cs-grenade/contracts/access";
import { UserId } from "@cs-grenade/contracts/auth";

import { query } from "../database.ts";
import { zql } from "../schema.ts";
import { syncOperation } from "../telemetry-names.ts";
import { accessOf, memberRankOf, roleGrantOf } from "./access.ts";
import { GrantedRole, StoredRole } from "./stored-role.ts";

export interface QueryRunner {
  run<TTable extends TableName, TReturn>(
    query: Query<TTable, SyncSchema, TReturn>,
  ): Promise<HumanReadable<TReturn>>;
}

export const instanceQuery = zql.instance.where("id", instanceId).one();

export const rolesOfMember = (userId: string) =>
  zql.role
    .where((role) =>
      role.or(
        role.cmp("id", everyoneRoleId),
        role.exists("memberRoles", (memberRole) => memberRole.where("userId", userId)),
      ),
    )
    .related("rolePermissions");

const Instance = Schema.OptionFromUndefinedOr(Schema.Struct({ ownerId: UserId }));

const MemberWithRoles = Schema.OptionFromUndefinedOr(
  Schema.Struct({
    memberRoles: Schema.Array(Schema.Struct({ role: StoredRole })),
  }),
);

export const loadAccess = Effect.fn(syncOperation("Access.load"))(function* (
  db: QueryRunner,
  userId: UserId,
) {
  const memberRow = yield* query("Access.member", {
    schema: Schema.OptionFromUndefinedOr(Schema.Struct({ id: UserId })),
    run: () => db.run(zql.user.where("id", userId).one()),
  });
  if (Option.isNone(memberRow)) {
    return accessOf({ userId, isOwner: false, roles: [] });
  }

  const instance = yield* query("Access.owner", {
    schema: Instance,
    run: () => db.run(instanceQuery),
  });
  const roles = yield* query("Access.roles", {
    schema: Schema.Array(GrantedRole),
    run: () => db.run(rolesOfMember(userId)),
  });

  return accessOf({
    userId,
    isOwner: Option.exists(instance, ({ ownerId }) => ownerId === userId),
    roles: Array.map(roles, roleGrantOf),
  });
});

export const loadMemberRank = Effect.fn(syncOperation("Access.loadMemberRank"))(function* (
  db: QueryRunner,
  userId: UserId,
) {
  const instance = yield* query("Access.owner", {
    schema: Instance,
    run: () => db.run(instanceQuery),
  });
  const memberRow = yield* query("Access.memberRoles", {
    schema: MemberWithRoles,
    run: () =>
      db.run(
        zql.user
          .where("id", userId)
          .related("memberRoles", (memberRole) => memberRole.related("role"))
          .one(),
      ),
  });

  const isOwner = Option.exists(instance, ({ ownerId }) => ownerId === userId);

  return Option.map(memberRow, (member) =>
    memberRankOf({ userId, isOwner, roles: Array.map(member.memberRoles, ({ role }) => role) }),
  );
});

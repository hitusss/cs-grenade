import type { HumanReadable, Query } from "@rocicorp/zero";
import type { SyncSchema } from "../schema.ts";

import { Array, Option, Effect, Schema } from "effect";

import { everyoneRoleId } from "@cs-grenade/contracts/access";
import { UserId } from "@cs-grenade/contracts/auth";

import { query } from "../database.ts";
import { zql } from "../schema.ts";
import { syncOperation } from "../telemetry-names.ts";
import { accessForMember, memberRankOf } from "./access.ts";
import { GrantedRole, roleGrant, StoredRole } from "./stored-role.ts";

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

const Instance = Schema.OptionFromUndefinedOr(Schema.Struct({ ownerId: UserId }));

const MemberWithRoles = Schema.OptionFromUndefinedOr(
  Schema.Struct({
    memberRoles: Schema.Array(Schema.Struct({ role: StoredRole })),
  }),
);

export const loadAccess = Effect.fn(syncOperation("Access.load"))(function* (
  db: QueryRunner,
  userID: UserId,
) {
  const memberRow = yield* query("Access.member", {
    schema: Schema.OptionFromUndefinedOr(Schema.Struct({ id: UserId })),
    run: () => db.run(zql.user.where("id", userID).one()),
  });

  if (Option.isNone(memberRow)) {
    return accessForMember({ userID, isOwner: false, roles: [] });
  }

  const installation = yield* query("Access.owner", {
    schema: Instance,
    run: () => db.run(instanceQuery),
  });
  const roles = yield* query("Access.roles", {
    schema: Schema.Array(GrantedRole),
    run: () => db.run(rolesOfMember(userID)),
  });

  return accessForMember({
    userID,
    isOwner: Option.exists(installation, (instance) => instance.ownerId === userID),
    roles: Array.map(roles, roleGrant),
  });
});

export const findMemberRank = Effect.fn(syncOperation("Access.loadMemberRank"))(function* (
  db: QueryRunner,
  userID: UserId,
) {
  const installation = yield* query("Access.owner", {
    schema: Instance,
    run: () => db.run(instanceQuery),
  });
  const memberRow = yield* query("Access.memberRoles", {
    schema: MemberWithRoles,
    run: () =>
      db.run(
        zql.user
          .where("id", userID)
          .related("memberRoles", (memberRole) => memberRole.related("role"))
          .one(),
      ),
  });

  const isOwner = Option.exists(installation, (instance) => instance.ownerId === userID);

  return Option.map(memberRow, (member) =>
    memberRankOf({ userID, isOwner, roles: Array.map(member.memberRoles, ({ role }) => role) }),
  );
});

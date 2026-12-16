import type { HumanReadable, Query } from "@rocicorp/zero";
import type { SyncSchema } from "../schema.ts";

import { Effect, Schema } from "effect";

import { everyoneRoleId, Permission, RoleId } from "@cs-grenade/contracts/access";
import { UserId } from "@cs-grenade/contracts/auth";

import { query } from "../errors.ts";
import { zql } from "../schema.ts";
import { syncOperation } from "../telemetry-names.ts";
import { rankOf, resolveAccess } from "./access.ts";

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

export const StoredRole = Schema.Struct({
  id: RoleId,
  rank: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
});
export const GrantedRole = Schema.Struct({
  ...StoredRole.fields,
  rolePermissions: Schema.Array(Schema.Struct({ permission: Permission })),
});
export interface GrantedRole extends Schema.Schema.Type<typeof GrantedRole> {}

export const roleGrant = ({ id, rank, rolePermissions }: GrantedRole) => ({
  id,
  rank,
  permissions: rolePermissions.map(({ permission }) => permission),
});

const Instance = Schema.UndefinedOr(Schema.Struct({ ownerId: UserId }));
const MemberWithRoles = Schema.UndefinedOr(
  Schema.Struct({
    memberRoles: Schema.Array(Schema.Struct({ role: StoredRole })),
  }),
);

export const loadAccess = Effect.fn(syncOperation("Access.load"))(function* (
  db: QueryRunner,
  userID: UserId,
) {
  const member = yield* query(
    "Access.member",
    Schema.UndefinedOr(Schema.Struct({ id: UserId })),
    () => db.run(zql.user.where("id", userID).one()),
  );
  if (member === undefined) return resolveAccess({ userID, ownerID: undefined, roles: [] });
  const instance = yield* query("Access.owner", Instance, () => db.run(instanceQuery));
  const roles = yield* query("Access.roles", Schema.Array(GrantedRole), () =>
    db.run(rolesOfMember(userID)),
  );
  return resolveAccess({ userID, ownerID: instance?.ownerId, roles: roles.map(roleGrant) });
});

export const loadMemberRank = Effect.fn(syncOperation("Access.loadMemberRank"))(function* (
  db: QueryRunner,
  userID: UserId,
) {
  const instance = yield* query("Access.owner", Instance, () => db.run(instanceQuery));
  const member = yield* query("Access.memberRoles", MemberWithRoles, () =>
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
    rank: isOwner ? Number.POSITIVE_INFINITY : rankOf(member.memberRoles.map(({ role }) => role)),
  };
});

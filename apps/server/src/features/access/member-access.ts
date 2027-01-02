import type { Access } from "@cs-grenade/sync";
import type { AnyRelations } from "drizzle-orm";
import type { PgAsyncDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

import { eq, inArray, or, sql } from "drizzle-orm";
import { Array, Context, Effect, Layer, Option, pipe, Schema } from "effect";

import { instanceId, Permission } from "@cs-grenade/contracts/access";
import { UserId } from "@cs-grenade/contracts/auth";
import { everyoneRoleId } from "@cs-grenade/contracts/roles";
import { Database } from "@cs-grenade/db";
import { instance, memberRole, role, rolePermission } from "@cs-grenade/db/schema/access";
import { user } from "@cs-grenade/db/schema/auth";
import { resolveAccess, StoredRole } from "@cs-grenade/sync";

import { observeOperation } from "@/operation-telemetry";
import { operations } from "./telemetry-names.ts";

class MemberAccessError extends Schema.TaggedError<
  MemberAccessError,
  { readonly brand: unique symbol }
>()("MemberAccessError", { cause: Schema.Defect() }) {}

export const accessErrors = {
  [MemberAccessError.identifier]: "database",
} as const;

const accessError = (cause: unknown) => new MemberAccessError({ cause });

export class MemberAccess extends Context.Service<
  MemberAccess,
  { readonly load: (userId: UserId) => Effect.Effect<Access, MemberAccessError> }
>()("@cs-grenade/server/features/access/member-access/MemberAccess") {
  static readonly layer = Layer.effect(
    MemberAccess,
    Effect.gen(function* () {
      const database = yield* Database;

      return memberAccessFromDatabase(database);
    }),
  );
}

const decodeAccess = Schema.decodeUnknownEffect(
  Schema.Array(
    Schema.Struct({
      userId: UserId,
      ownerId: Schema.OptionFromNullOr(UserId),
      assignedRole: Schema.OptionFromNullOr(StoredRole),
      permissions: Schema.Array(Permission),
    }),
  ),
);

export const memberAccessFromDatabase = <
  Result extends PgQueryResultHKT,
  Relations extends AnyRelations,
>(
  db: PgAsyncDatabase<Result, Relations>,
) =>
  MemberAccess.of({
    load: Effect.fn(operations.load)(function* (userId: UserId) {
      const assigned = db
        .select({ id: memberRole.roleId })
        .from(memberRole)
        .where(eq(memberRole.userId, userId));
      const grants = db
        .select({ permission: rolePermission.permission })
        .from(rolePermission)
        .where(eq(rolePermission.roleId, role.id));
      const found = yield* Effect.tryPromise({
        try: () =>
          db
            .select({
              userId: user.id,
              ownerId: instance.ownerId,
              assignedRole: { id: role.id, rank: role.rank },
              permissions: sql`array(${grants})`,
            })
            .from(user)
            .leftJoin(instance, eq(instance.id, instanceId))
            .leftJoin(role, or(eq(role.id, everyoneRoleId), inArray(role.id, assigned)))
            .where(eq(user.id, userId)),
        catch: accessError,
      });
      const rows = yield* Effect.mapError(decodeAccess(found), accessError);
      const owner = pipe(
        rows,
        Array.head,
        Option.flatMap(({ ownerId }) => ownerId),
      );
      const roles = pipe(
        rows,
        Array.map(({ assignedRole, permissions }) =>
          Option.map(assignedRole, (role) => ({ ...role, permissions })),
        ),
        Array.getSomes,
      );

      return resolveAccess({ userId, ownerId: owner, roles });
    }, observeOperation.access.load),
  });

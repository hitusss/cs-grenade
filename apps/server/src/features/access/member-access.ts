import type { AnyRelations } from "drizzle-orm";
import type { PgAsyncDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

import { eq, inArray, or, sql } from "drizzle-orm";
import { Array, Context, Effect, Layer, Option, pipe, Schema } from "effect";

import { Permission, everyoneRoleId, RoleId } from "@cs-grenade/contracts/access";
import { UserId } from "@cs-grenade/contracts/auth";
import { Database } from "@cs-grenade/db";
import { instance, memberRole, role, rolePermission } from "@cs-grenade/db/schema/access";
import { user } from "@cs-grenade/db/schema/auth";
import { resolveAccess, type Access } from "@cs-grenade/sync";

import { observeOperation } from "@/operation-telemetry";
import { operations } from "./telemetry-names.ts";

export class MemberAccessError extends Schema.TaggedError<
  MemberAccessError,
  { readonly brand: unique symbol }
>()("MemberAccessError", { operation: Schema.String, cause: Schema.Defect() }) {}

export const accessErrors = {
  [MemberAccessError.identifier]: "database",
} as const;

const accessError = (operation: string) => (cause: unknown) =>
  new MemberAccessError({ operation, cause });

export class MemberAccess extends Context.Service<
  MemberAccess,
  { readonly load: (userID: UserId) => Effect.Effect<Access, MemberAccessError> }
>()("@cs-grenade/server/features/access/MemberAccess") {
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
      userID: UserId,
      ownerID: Schema.OptionFromNullOr(UserId),
      assignedRole: Schema.OptionFromNullOr(
        Schema.Struct({
          id: RoleId,
          rank: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
        }),
      ),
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
    load: Effect.fn(operations.access)(function* (userID: UserId) {
      const assigned = db
        .select({ id: memberRole.roleId })
        .from(memberRole)
        .where(eq(memberRole.userId, userID));
      const grants = db
        .select({ permission: rolePermission.permission })
        .from(rolePermission)
        .where(eq(rolePermission.roleId, role.id));
      const found = yield* Effect.tryPromise({
        try: () =>
          db
            .select({
              userID: user.id,
              ownerID: instance.ownerId,
              assignedRole: { id: role.id, rank: role.rank },
              permissions: sql`array(${grants})`,
            })
            .from(user)
            .leftJoin(instance, eq(instance.id, "instance"))
            .leftJoin(role, or(eq(role.id, everyoneRoleId), inArray(role.id, assigned)))
            .where(eq(user.id, userID)),
        catch: accessError(operations.access),
      });
      const rows = yield* Effect.mapError(decodeAccess(found), accessError(operations.access));
      const owner = pipe(
        rows,
        Array.head,
        Option.flatMap(({ ownerID }) => ownerID),
      );
      const roles = pipe(
        rows,
        Array.map(({ assignedRole, permissions }) =>
          Option.map(assignedRole, (role) => ({ ...role, permissions })),
        ),
        Array.getSomes,
      );

      return resolveAccess({ userID, ownerID: owner, roles });
    }, observeOperation.access),
  });

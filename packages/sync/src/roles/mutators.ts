import { Array, Option, Clock, Effect, Schema } from "effect";

import {
  Permission,
  everyoneRoleId,
  everyoneRoleRank,
  RoleColor,
  RoleId,
  RoleIdsHighestFirst,
  RoleName,
  ranksOf,
} from "@cs-grenade/contracts/access";

import { can, canChangePermissions, canDeleteRole, canEditRole } from "../access/access.ts";
import { GrantedRole, roleGrant, StoredRole } from "../access/stored-role.ts";
import { operation, query } from "../database.ts";
import { defineWorkflow } from "../define.ts";
import { rejectExistingId } from "../reject-existing-id.ts";
import { Rejection } from "../rejection.ts";
import { zql } from "../schema.ts";
import { reorderRoles, Reorder } from "./reorder-roles.ts";

const CreateRole = Schema.Struct({ id: RoleId, name: RoleName });

const UpdateRole = Schema.Struct({
  id: RoleId,
  name: Schema.optionalKey(RoleName),
  color: Schema.optionalKey(RoleColor),
  permissions: Schema.optionalKey(Schema.Array(Permission)),
});

const DeleteRole = Schema.Struct({ id: RoleId });

const ReorderRoles = Schema.Struct({ order: RoleIdsHighestFirst });

const rolesAboveEveryone = zql.role.where("id", "!=", everyoneRoleId);

export const roleMutators = {
  create: defineWorkflow("Roles.create", {
    schema: CreateRole,
    body: function* ({ tx, ctx, args }) {
      if (ctx.location === "server" && !can(ctx.access, "role.create")) {
        return yield* Effect.fail(Rejection.cases.CannotCreateRole.make({ roleId: args.id }));
      }

      yield* rejectExistingId(tx, {
        lookup: zql.role.where("id", args.id).one(),
        onConflict: Rejection.cases.DuplicateRole.make({ roleId: args.id }),
      });

      const nextUpdatedAt = yield* Clock.currentTimeMillis;
      const roles = yield* query("Roles.aboveEveryone", {
        schema: Schema.Array(StoredRole),
        run: () => tx.run(rolesAboveEveryone),
      });

      for (const role of roles) {
        yield* operation("Roles.raiseRank", () =>
          tx.mutate.role.update({ id: role.id, rank: role.rank + 1, updatedAt: nextUpdatedAt }),
        );
      }
      yield* operation("Roles.insert", () =>
        tx.mutate.role.insert({
          id: args.id,
          name: args.name,
          color: null,
          rank: everyoneRoleRank + 1,
        }),
      );
    },
  }),

  update: defineWorkflow("Roles.update", {
    schema: UpdateRole,
    body: function* ({ tx, ctx, args }) {
      if (ctx.location === "server" && !can(ctx.access, "role.update")) {
        return yield* Effect.fail(Rejection.cases.CannotEditRole.make({ roleId: args.id }));
      }

      const storedRole = yield* query("Roles.grants", {
        schema: Schema.OptionFromUndefinedOr(GrantedRole),
        run: () => tx.run(zql.role.where("id", args.id).related("rolePermissions").one()),
      });
      if (Option.isNone(storedRole)) {
        return yield* Effect.fail(Rejection.cases.MissingRole.make({ roleId: args.id }));
      }

      const role = storedRole.value;
      const before = roleGrant(role).permissions;
      if (ctx.location === "server") {
        if (!canEditRole(ctx.access, role)) {
          return yield* Effect.fail(Rejection.cases.RoleTooHighToEdit.make({ roleId: args.id }));
        }

        if (
          args.permissions !== undefined &&
          !canChangePermissions(ctx.access, { before, after: args.permissions })
        ) {
          return yield* Effect.fail(
            Rejection.cases.CannotChangePermissions.make({ roleId: args.id }),
          );
        }
      }
      if (role.id === everyoneRoleId && (args.name !== undefined || args.color !== undefined)) {
        return yield* Effect.fail(Rejection.cases.CannotRenameEveryone.make({}));
      }

      if (args.name !== undefined || args.color !== undefined) {
        const nextUpdatedAt = yield* Clock.currentTimeMillis;
        yield* operation("Roles.updateDetails", () =>
          tx.mutate.role.update({
            id: role.id,
            updatedAt: nextUpdatedAt,
            ...(args.name === undefined ? {} : { name: args.name }),
            ...(args.color === undefined ? {} : { color: args.color }),
          }),
        );
      }
      if (args.permissions !== undefined) {
        const after = new globalThis.Set(args.permissions);
        for (const { permission } of role.rolePermissions) {
          if (!after.has(permission)) {
            yield* operation("Roles.deletePermission", () =>
              tx.mutate.rolePermission.delete({ roleId: role.id, permission }),
            );
          }
        }
        for (const permission of after) {
          if (!Array.contains(before, permission)) {
            yield* operation("Roles.insertPermission", () =>
              tx.mutate.rolePermission.insert({ roleId: role.id, permission }),
            );
          }
        }
      }
    },
  }),

  delete: defineWorkflow("Roles.delete", {
    schema: DeleteRole,
    body: function* ({ tx, ctx, args }) {
      if (ctx.location === "server" && !can(ctx.access, "role.delete")) {
        return yield* Effect.fail(Rejection.cases.CannotDeleteRole.make({ roleId: args.id }));
      }

      if (args.id === everyoneRoleId) {
        return yield* Effect.fail(Rejection.cases.CannotDeleteEveryone.make({}));
      }

      const storedRole = yield* query("Roles.lookup", {
        schema: Schema.OptionFromUndefinedOr(StoredRole),
        run: () => tx.run(zql.role.where("id", args.id).one()),
      });
      if (Option.isNone(storedRole)) {
        return;
      }

      const role = storedRole.value;
      if (ctx.location === "server" && !canDeleteRole(ctx.access, role)) {
        return yield* Effect.fail(Rejection.cases.RoleTooHighToDelete.make({ roleId: args.id }));
      }

      yield* operation("Roles.deleteRow", () => tx.mutate.role.delete({ id: role.id }));
    },
  }),

  reorder: defineWorkflow("Roles.reorder", {
    schema: ReorderRoles,
    body: function* ({ tx, ctx, args }) {
      if (ctx.location === "server" && !can(ctx.access, "role.update")) {
        return yield* Effect.fail(Rejection.cases.CannotReorderRoles.make({}));
      }

      const current = yield* query("Roles.aboveEveryone", {
        schema: Schema.Array(StoredRole),
        run: () => tx.run(rolesAboveEveryone),
      });
      const reorder: Reorder =
        ctx.location === "server"
          ? reorderRoles(ctx.access, { current, order: args.order })
          : Reorder.Reordered({ ranks: ranksOf(args.order) });
      const ordered = yield* Reorder.$match(reorder, {
        Reordered: ({ ranks }) => Effect.succeed(ranks),
        NotAllowed: () => Effect.fail(Rejection.cases.CannotReorderRoles.make({})),
        OutOfDate: () => Effect.fail(Rejection.cases.StaleRoles.make({})),
        MovesHigherRole: () => Effect.fail(Rejection.cases.RoleTooHighToMove.make({})),
      });
      const ranks = new globalThis.Map<RoleId, number>(
        Array.map(current, (role) => [role.id, role.rank]),
      );
      const nextUpdatedAt = yield* Clock.currentTimeMillis;

      for (const role of ordered) {
        const previousRank = Option.fromUndefinedOr(ranks.get(role.id));
        if (Option.isSome(previousRank) && previousRank.value !== role.rank) {
          yield* operation("Roles.updateRank", () =>
            tx.mutate.role.update({ ...role, updatedAt: nextUpdatedAt }),
          );
        }
      }
    },
  }),
};

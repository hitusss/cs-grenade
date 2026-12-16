import { Clock, Effect, Schema } from "effect";

import {
  everyoneRoleId,
  everyoneRoleRank,
  Permission,
  RoleId,
  RoleIdsHighestFirst,
  ranksOf,
} from "@cs-grenade/contracts/access";

import {
  can,
  canChangePermissions,
  canDeleteRole,
  canEditRole,
  reorderRoles,
  Reorder,
} from "../access/access.ts";
import { GrantedRole, roleGrant, StoredRole } from "../access/load.ts";
import { defineWorkflow } from "../define.ts";
import { operation, query, reject } from "../errors.ts";
import { rejectExistingId } from "../reject-existing-id.ts";
import { zql } from "../schema.ts";

export const RoleName = Schema.String.check(Schema.isTrimmed(), Schema.isBetweenLength(1, 100));
export const RoleColor = Schema.NullOr(Schema.String.check(Schema.isPattern(/^#[0-9a-f]{6}$/)));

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
  create: defineWorkflow("Roles.create", CreateRole, function* ({ tx, ctx, args }) {
    if (ctx.location === "server" && !can(ctx.access, "role.create")) {
      return yield* reject("You can't create Roles.");
    }
    yield* rejectExistingId(
      tx,
      zql.role.where("id", args.id).one(),
      "A Role with this id already exists.",
    );
    const now = yield* Clock.currentTimeMillis;
    const roles = yield* query("Roles.aboveEveryone", Schema.Array(StoredRole), () =>
      tx.run(rolesAboveEveryone),
    );
    for (const role of roles) {
      yield* operation("Roles.raiseRank", () =>
        tx.mutate.role.update({ id: role.id, rank: role.rank + 1, updatedAt: now }),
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
  }),

  update: defineWorkflow("Roles.update", UpdateRole, function* ({ tx, ctx, args }) {
    if (ctx.location === "server" && !can(ctx.access, "role.update")) {
      return yield* reject("You can't edit Roles.");
    }
    const role = yield* query("Roles.grants", Schema.UndefinedOr(GrantedRole), () =>
      tx.run(zql.role.where("id", args.id).related("rolePermissions").one()),
    );
    if (role === undefined) return yield* reject("That Role no longer exists.");
    const before = roleGrant(role).permissions;
    if (ctx.location === "server") {
      if (!canEditRole(ctx.access, role)) {
        return yield* reject("You can only edit Roles below your highest Role.");
      }
      if (
        args.permissions !== undefined &&
        !canChangePermissions(ctx.access, before, args.permissions)
      ) {
        return yield* reject("You can only change Permissions you have yourself.");
      }
    }
    if (role.id === everyoneRoleId && (args.name !== undefined || args.color !== undefined)) {
      return yield* reject("@everyone can't be renamed or recolored.");
    }
    if (args.name !== undefined || args.color !== undefined) {
      const updatedAt = yield* Clock.currentTimeMillis;
      yield* operation("Roles.updateDetails", () =>
        tx.mutate.role.update({
          id: role.id,
          updatedAt,
          ...(args.name === undefined ? {} : { name: args.name }),
          ...(args.color === undefined ? {} : { color: args.color }),
        }),
      );
    }
    if (args.permissions !== undefined) {
      const after = new Set(args.permissions);
      for (const { permission } of role.rolePermissions) {
        if (!after.has(permission)) {
          yield* operation("Roles.deletePermission", () =>
            tx.mutate.rolePermission.delete({ roleId: role.id, permission }),
          );
        }
      }
      for (const permission of after) {
        if (!before.includes(permission)) {
          yield* operation("Roles.insertPermission", () =>
            tx.mutate.rolePermission.insert({ roleId: role.id, permission }),
          );
        }
      }
    }
  }),

  delete: defineWorkflow("Roles.delete", DeleteRole, function* ({ tx, ctx, args }) {
    if (ctx.location === "server" && !can(ctx.access, "role.delete")) {
      return yield* reject("You can't delete Roles.");
    }
    if (args.id === everyoneRoleId) return yield* reject("@everyone can't be deleted.");
    const role = yield* query("Roles.lookup", Schema.UndefinedOr(StoredRole), () =>
      tx.run(zql.role.where("id", args.id).one()),
    );
    if (role === undefined) return;
    if (ctx.location === "server" && !canDeleteRole(ctx.access, role)) {
      return yield* reject("You can only delete Roles below your highest Role.");
    }
    yield* operation("Roles.deleteRow", () => tx.mutate.role.delete({ id: role.id }));
  }),

  reorder: defineWorkflow("Roles.reorder", ReorderRoles, function* ({ tx, ctx, args }) {
    if (ctx.location === "server" && !can(ctx.access, "role.update")) {
      return yield* reject("You can't edit Roles.");
    }
    const current = yield* query("Roles.aboveEveryone", Schema.Array(StoredRole), () =>
      tx.run(rolesAboveEveryone),
    );
    const reorder: Reorder =
      ctx.location === "server"
        ? reorderRoles(ctx.access, current, args.order)
        : Reorder.Reordered({ ranks: ranksOf(args.order) });
    const ordered = yield* Reorder.$match(reorder, {
      Reordered: ({ ranks }) => Effect.succeed(ranks),
      NotAllowed: () => reject("You can't edit Roles."),
      OutOfDate: () => reject("The Roles changed meanwhile. Try again."),
      MovesHigherRole: () => reject("You can only move Roles below your highest Role."),
    });
    const ranks = new Map<string, number>(current.map((role) => [role.id, role.rank]));
    const now = yield* Clock.currentTimeMillis;
    for (const role of ordered) {
      if (ranks.has(role.id) && ranks.get(role.id) !== role.rank) {
        yield* operation("Roles.updateRank", () =>
          tx.mutate.role.update({ ...role, updatedAt: now }),
        );
      }
    }
  }),
};

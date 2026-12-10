import * as Schema from "effect/Schema";

import {
  everyoneRoleId,
  everyoneRoleRank,
  Permission,
  RoleIdsHighestFirst,
  ranksOf,
} from "@cs-grenade/contracts/access";

import {
  can,
  canChangePermissions,
  canDeleteRole,
  canEditRole,
  permissionsOf,
  reorderRoles,
  type Reorder,
} from "../access/access.ts";
import { defineMutator } from "../define.ts";
import { reject } from "../errors.ts";
import { zql } from "../schema.ts";

export const RoleName = Schema.String.check(Schema.isTrimmed(), Schema.isBetweenLength(1, 100));
export const RoleColor = Schema.NullOr(Schema.String.check(Schema.isPattern(/^#[0-9a-f]{6}$/)));

const CreateRole = Schema.Struct({ id: Schema.String.check(Schema.isNonEmpty()), name: RoleName });

const UpdateRole = Schema.Struct({
  id: Schema.String,
  name: Schema.optionalKey(RoleName),
  color: Schema.optionalKey(RoleColor),
  permissions: Schema.optionalKey(Schema.Array(Permission)),
});

const DeleteRole = Schema.Struct({ id: Schema.String });

const ReorderRoles = Schema.Struct({ order: RoleIdsHighestFirst });

const rolesAboveEveryone = zql.role.where("id", "!=", everyoneRoleId);

export const roleMutators = {
  create: defineMutator(Schema.toStandardSchemaV1(CreateRole), async ({ tx, ctx, args }) => {
    if (ctx.location === "server" && !can(ctx.access, "role.create")) {
      reject("You can't create Roles.");
    }
    // Zero's insert skips ids that exist, which would leave the ranks shifted for nothing.
    if ((await tx.run(zql.role.where("id", args.id).one())) !== undefined) {
      reject("A Role with this id already exists.");
    }
    const now = Date.now();
    for (const role of await tx.run(rolesAboveEveryone)) {
      await tx.mutate.role.update({ id: role.id, rank: role.rank + 1, updatedAt: now });
    }
    await tx.mutate.role.insert({
      id: args.id,
      name: args.name,
      color: null,
      rank: everyoneRoleRank + 1,
    });
  }),

  update: defineMutator(Schema.toStandardSchemaV1(UpdateRole), async ({ tx, ctx, args }) => {
    if (ctx.location === "server" && !can(ctx.access, "role.update")) {
      reject("You can't edit Roles.");
    }
    const role = await tx.run(zql.role.where("id", args.id).related("rolePermissions").one());
    if (role === undefined) return reject("That Role no longer exists.");
    const before = permissionsOf(role);
    if (ctx.location === "server") {
      if (!canEditRole(ctx.access, role)) {
        reject("You can only edit Roles below your highest Role.");
      }
      if (
        args.permissions !== undefined &&
        !canChangePermissions(ctx.access, before, args.permissions)
      ) {
        reject("You can only change Permissions you have yourself.");
      }
    }
    if (role.id === everyoneRoleId && (args.name !== undefined || args.color !== undefined)) {
      reject("@everyone can't be renamed or recolored.");
    }
    if (args.name !== undefined || args.color !== undefined) {
      await tx.mutate.role.update({
        id: role.id,
        updatedAt: Date.now(),
        ...(args.name === undefined ? {} : { name: args.name }),
        ...(args.color === undefined ? {} : { color: args.color }),
      });
    }
    if (args.permissions !== undefined) {
      const after = new Set(args.permissions);
      for (const { permission } of role.rolePermissions) {
        if (!after.has(permission)) {
          await tx.mutate.rolePermission.delete({ roleId: role.id, permission });
        }
      }
      for (const permission of after) {
        if (!before.includes(permission)) {
          await tx.mutate.rolePermission.insert({ roleId: role.id, permission });
        }
      }
    }
  }),

  delete: defineMutator(Schema.toStandardSchemaV1(DeleteRole), async ({ tx, ctx, args }) => {
    if (ctx.location === "server" && !can(ctx.access, "role.delete")) {
      reject("You can't delete Roles.");
    }
    if (args.id === everyoneRoleId) reject("@everyone can't be deleted.");
    const role = await tx.run(zql.role.where("id", args.id).one());
    if (role === undefined) return;
    if (ctx.location === "server" && !canDeleteRole(ctx.access, role)) {
      reject("You can only delete Roles below your highest Role.");
    }
    await tx.mutate.role.delete({ id: role.id });
  }),

  reorder: defineMutator(Schema.toStandardSchemaV1(ReorderRoles), async ({ tx, ctx, args }) => {
    if (ctx.location === "server" && !can(ctx.access, "role.update")) {
      reject("You can't edit Roles.");
    }
    const current = await tx.run(rolesAboveEveryone);
    const reorder: Reorder =
      ctx.location === "server"
        ? reorderRoles(ctx.access, current, args.order)
        : { _tag: "Reordered", ranks: ranksOf(args.order) };
    switch (reorder._tag) {
      case "NotAllowed":
        return reject("You can't edit Roles.");
      case "OutOfDate":
        return reject("The Roles changed meanwhile. Try again.");
      case "MovesHigherRole":
        return reject("You can only move Roles below your highest Role.");
    }
    const ranks = new Map(current.map((role) => [role.id, role.rank]));
    const now = Date.now();
    for (const role of reorder.ranks) {
      if (ranks.has(role.id) && ranks.get(role.id) !== role.rank) {
        await tx.mutate.role.update({ ...role, updatedAt: now });
      }
    }
  }),
};

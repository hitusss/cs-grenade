import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { RoleId } from "@cs-grenade/contracts/access";

import { can, canGiveRole, canRemoveMember, canTakeRole, permissionsOf } from "../access/access.ts";
import { loadMemberRank } from "../access/load.ts";
import { defineMutator } from "../define.ts";
import { reject } from "../errors.ts";
import { zql } from "../schema.ts";

const MemberRoleChange = Schema.Struct({ userId: Schema.String, roleId: RoleId });

const RemoveMember = Schema.Struct({ userId: Schema.String });

export const memberMutators = {
  addRole: defineMutator(Schema.toStandardSchemaV1(MemberRoleChange), async ({ tx, ctx, args }) => {
    if (ctx.location === "server") {
      if (!can(ctx.access, "member.update")) reject("You can't manage Member Roles.");
      const member = await Effect.runPromise(loadMemberRank(tx, args.userId));
      const role = await tx.run(zql.role.where("id", args.roleId).related("rolePermissions").one());
      if (member === undefined || role === undefined) {
        return reject("That Member or Role no longer exists.");
      }
      if (!canGiveRole(ctx.access, member, { ...role, permissions: permissionsOf(role) })) {
        reject(
          "You can only give Roles below your highest Role, with no Permissions you lack, to Members below you.",
        );
      }
    }
    await tx.mutate.memberRole.upsert({
      userId: args.userId,
      roleId: args.roleId,
      updatedAt: Date.now(),
    });
  }),

  removeRole: defineMutator(
    Schema.toStandardSchemaV1(MemberRoleChange),
    async ({ tx, ctx, args }) => {
      if (ctx.location === "server") {
        if (!can(ctx.access, "member.update")) reject("You can't manage Member Roles.");
        const member = await Effect.runPromise(loadMemberRank(tx, args.userId));
        const role = await tx.run(zql.role.where("id", args.roleId).one());
        if (member === undefined || role === undefined) return;
        if (!canTakeRole(ctx.access, member, role)) {
          reject("You can only take Roles below your highest Role from Members below you.");
        }
      }
      await tx.mutate.memberRole.delete({ userId: args.userId, roleId: args.roleId });
    },
  ),

  remove: defineMutator(Schema.toStandardSchemaV1(RemoveMember), async ({ tx, ctx, args }) => {
    if (ctx.location === "server") {
      if (!can(ctx.access, "member.delete")) reject("You can't remove Members.");
      const member = await Effect.runPromise(loadMemberRank(tx, args.userId));
      if (member === undefined) return;
      if (!canRemoveMember(ctx.access, member)) {
        reject("You can only remove Members below your highest Role, and never the Owner.");
      }
    }
    await tx.mutate.user.delete({ id: args.userId });
  }),
};

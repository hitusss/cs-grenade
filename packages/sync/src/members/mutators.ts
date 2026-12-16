import { Clock, Schema } from "effect";

import { RoleId } from "@cs-grenade/contracts/access";
import { UserId } from "@cs-grenade/contracts/auth";

import { can, canGiveRole, canRemoveMember, canTakeRole } from "../access/access.ts";
import { GrantedRole, loadMemberRank, roleGrant, StoredRole } from "../access/load.ts";
import { defineWorkflow } from "../define.ts";
import { operation, query, reject } from "../errors.ts";
import { zql } from "../schema.ts";

const MemberRoleChange = Schema.Struct({ userId: UserId, roleId: RoleId });
const RemoveMember = Schema.Struct({ userId: UserId });

export const memberMutators = {
  addRole: defineWorkflow("Members.addRole", MemberRoleChange, function* ({ tx, ctx, args }) {
    if (ctx.location === "server") {
      if (!can(ctx.access, "member.update")) return yield* reject("You can't manage Member Roles.");
      const member = yield* loadMemberRank(tx, args.userId);
      const role = yield* query("Members.grantedRole", Schema.UndefinedOr(GrantedRole), () =>
        tx.run(zql.role.where("id", args.roleId).related("rolePermissions").one()),
      );
      if (member === undefined || role === undefined) {
        return yield* reject("That Member or Role no longer exists.");
      }
      if (!canGiveRole(ctx.access, member, roleGrant(role))) {
        return yield* reject(
          "You can only give Roles below your highest Role, with no Permissions you lack, to Members below you.",
        );
      }
    }
    const updatedAt = yield* Clock.currentTimeMillis;
    yield* operation("Members.upsertRole", () =>
      tx.mutate.memberRole.upsert({ ...args, updatedAt }),
    );
  }),
  removeRole: defineWorkflow("Members.removeRole", MemberRoleChange, function* ({ tx, ctx, args }) {
    if (ctx.location === "server") {
      if (!can(ctx.access, "member.update")) return yield* reject("You can't manage Member Roles.");
      const member = yield* loadMemberRank(tx, args.userId);
      const role = yield* query("Members.role", Schema.UndefinedOr(StoredRole), () =>
        tx.run(zql.role.where("id", args.roleId).one()),
      );
      if (member === undefined || role === undefined) return;
      if (!canTakeRole(ctx.access, member, role)) {
        return yield* reject(
          "You can only take Roles below your highest Role from Members below you.",
        );
      }
    }
    yield* operation("Members.deleteRole", () => tx.mutate.memberRole.delete(args));
  }),
  remove: defineWorkflow("Members.remove", RemoveMember, function* ({ tx, ctx, args }) {
    if (ctx.location === "server") {
      if (!can(ctx.access, "member.delete")) return yield* reject("You can't remove Members.");
      const member = yield* loadMemberRank(tx, args.userId);
      if (member === undefined) return;
      if (!canRemoveMember(ctx.access, member)) {
        return yield* reject(
          "You can only remove Members below your highest Role, and never the Owner.",
        );
      }
    }
    yield* operation("Members.delete", () => tx.mutate.user.delete({ id: args.userId }));
  }),
};

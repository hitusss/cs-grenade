import { Option, Clock, Effect, Schema } from "effect";

import { RoleId } from "@cs-grenade/contracts/access";
import { UserId } from "@cs-grenade/contracts/auth";

import {
  type Access,
  can,
  roleGrantBlock,
  memberRemovalBlock,
  roleChangeBlock,
} from "../access/access.ts";
import { findMemberRank, type QueryRunner } from "../access/load.ts";
import { GrantedRole, roleGrant, StoredRole } from "../access/stored-role.ts";
import { operation, query } from "../database.ts";
import { defineWorkflow } from "../define.ts";
import { Rejection } from "../rejection.ts";
import { zql } from "../schema.ts";

const MemberRoleChange = Schema.Struct({ userId: UserId, roleId: RoleId });
const RemoveMember = Schema.Struct({ userId: UserId });

const requireRoleManagement = Effect.fnUntraced(function* (
  tx: QueryRunner,
  access: Access,
  change: typeof MemberRoleChange.Type,
) {
  if (!can(access, "member.update")) {
    return yield* Effect.fail(Rejection.cases.CannotManageRoles.make(change));
  }
  return yield* findMemberRank(tx, change.userId);
});

export const memberMutators = {
  addRole: defineWorkflow("Members.addRole", {
    schema: MemberRoleChange,
    body: function* ({ tx, ctx, args }) {
      if (ctx.location === "server") {
        const memberRank = yield* requireRoleManagement(tx, ctx.access, args);
        const role = yield* query("Members.grantedRole", {
          schema: Schema.OptionFromUndefinedOr(GrantedRole),
          run: () => tx.run(zql.role.where("id", args.roleId).related("rolePermissions").one()),
        });
        if (Option.isNone(memberRank)) {
          return yield* Effect.fail(Rejection.cases.MissingMember.make({ userId: args.userId }));
        }
        if (Option.isNone(role)) {
          return yield* Effect.fail(Rejection.cases.MissingRole.make({ roleId: args.roleId }));
        }
        const block = roleGrantBlock(ctx.access, {
          member: memberRank.value,
          role: roleGrant(role.value),
        });
        if (block !== undefined) {
          return yield* Effect.fail(Rejection.cases.CannotGiveRole.make({ ...args, block }));
        }
      }
      const nextUpdatedAt = yield* Clock.currentTimeMillis;
      yield* operation("Members.upsertRole", () =>
        tx.mutate.memberRole.upsert({ ...args, updatedAt: nextUpdatedAt }),
      );
    },
  }),
  removeRole: defineWorkflow("Members.removeRole", {
    schema: MemberRoleChange,
    body: function* ({ tx, ctx, args }) {
      if (ctx.location === "server") {
        const memberRank = yield* requireRoleManagement(tx, ctx.access, args);
        const role = yield* query("Members.role", {
          schema: Schema.OptionFromUndefinedOr(StoredRole),
          run: () => tx.run(zql.role.where("id", args.roleId).one()),
        });
        if (Option.isNone(memberRank) || Option.isNone(role)) {
          return;
        }
        const block = roleChangeBlock(ctx.access, { member: memberRank.value, role: role.value });
        if (block !== undefined) {
          return yield* Effect.fail(Rejection.cases.CannotTakeRole.make({ ...args, block }));
        }
      }
      yield* operation("Members.deleteRole", () => tx.mutate.memberRole.delete(args));
    },
  }),
  remove: defineWorkflow("Members.remove", {
    schema: RemoveMember,
    body: function* ({ tx, ctx, args }) {
      if (ctx.location === "server") {
        if (!can(ctx.access, "member.delete")) {
          return yield* Effect.fail(
            Rejection.cases.CannotRemoveMembers.make({ userId: args.userId }),
          );
        }
        const memberRank = yield* findMemberRank(tx, args.userId);
        if (Option.isNone(memberRank)) {
          return;
        }
        const block = memberRemovalBlock(ctx.access, memberRank.value);
        if (block !== undefined) {
          return yield* Effect.fail(Rejection.cases.ProtectedMember.make({ ...args, block }));
        }
      }
      yield* operation("Members.delete", () => tx.mutate.user.delete({ id: args.userId }));
    },
  }),
};

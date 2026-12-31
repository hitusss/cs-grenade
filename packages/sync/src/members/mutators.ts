import { Option, Clock, Effect, Schema } from "effect";

import { RoleId } from "@cs-grenade/contracts/access";
import { UserId } from "@cs-grenade/contracts/auth";

import { type Access, can, roleGrantOf } from "../access/access.ts";
import { loadMemberRank, type QueryRunner } from "../access/load.ts";
import { GrantedRole, StoredRole } from "../access/stored-role.ts";
import { operation, query } from "../database.ts";
import { defineWorkflow } from "../define.ts";
import { Rejection } from "../rejection.ts";
import { zql } from "../schema.ts";
import { deleteInvitesOfMember } from "./delete-invites-of-member.ts";
import { memberRemovalBlock } from "./member-removal.ts";
import { roleChangeBlock, roleGrantBlock } from "./role-assignment.ts";

const MemberRoleChange = Schema.Struct({ userId: UserId, roleId: RoleId });
type MemberRoleChange = typeof MemberRoleChange.Type;

const RemoveMember = Schema.Struct({ userId: UserId });

const requireRoleManagement = Effect.fnUntraced(function* (
  tx: QueryRunner,
  { access, change }: { readonly access: Access; readonly change: MemberRoleChange },
) {
  if (!can(access, "member.update")) {
    return yield* Effect.fail(Rejection.cases.CannotManageRoles.make(change));
  }

  return yield* loadMemberRank(tx, change.userId);
});

export const memberMutators = {
  addRole: defineWorkflow("Members.addRole", {
    schema: MemberRoleChange,
    body: function* ({ tx, ctx, args }) {
      if (ctx.location === "server") {
        const memberRank = yield* requireRoleManagement(tx, {
          access: ctx.access,
          change: args,
        });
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
          role: roleGrantOf(role.value),
        });
        if (Option.isSome(block)) {
          return yield* Effect.fail(
            Rejection.cases.CannotGiveRole.make({ ...args, block: block.value }),
          );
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
        const memberRank = yield* requireRoleManagement(tx, {
          access: ctx.access,
          change: args,
        });
        const role = yield* query("Members.role", {
          schema: Schema.OptionFromUndefinedOr(StoredRole),
          run: () => tx.run(zql.role.where("id", args.roleId).one()),
        });
        if (Option.isNone(memberRank) || Option.isNone(role)) {
          return;
        }

        const block = roleChangeBlock(ctx.access, { member: memberRank.value, role: role.value });
        if (Option.isSome(block)) {
          return yield* Effect.fail(
            Rejection.cases.CannotTakeRole.make({ ...args, block: block.value }),
          );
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

        const memberRank = yield* loadMemberRank(tx, args.userId);
        if (Option.isNone(memberRank)) {
          return;
        }

        const block = memberRemovalBlock(ctx.access, memberRank.value);
        if (Option.isSome(block)) {
          return yield* Effect.fail(
            Rejection.cases.ProtectedMember.make({ ...args, block: block.value }),
          );
        }
      } else {
        yield* deleteInvitesOfMember(tx, args.userId);
      }

      yield* operation("Members.delete", () => tx.mutate.user.delete({ id: args.userId }));
    },
  }),
};

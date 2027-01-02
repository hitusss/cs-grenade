import { Clock, Effect, Option, Schema } from "effect";

import { UserId } from "@cs-grenade/contracts/auth";
import { RoleId } from "@cs-grenade/contracts/roles";

import { can, roleGrantOf } from "../access/access.ts";
import { findMemberRank } from "../access/load-access.ts";
import { GrantedRole, StoredRole } from "../access/stored-role.ts";
import { operation, query } from "../database.ts";
import { defineWorkflow } from "../define.ts";
import { Rejection } from "../rejection.ts";
import { zql } from "../schema.ts";
import { deleteInvitesOfMemberOnClient } from "./delete-invites-of-member.ts";
import { memberRemovalBlockOf } from "./member-removal.ts";
import { roleChangeBlockOf, roleGrantBlockOf } from "./role-assignment.ts";

const ChangeMemberRole = Schema.Struct({ userId: UserId, roleId: RoleId });

const RemoveMember = Schema.Struct({ userId: UserId });

export const memberMutators = {
  addRole: defineWorkflow("Members.addRole", {
    schema: ChangeMemberRole,
    body: function* ({ tx, ctx, args }) {
      if (ctx.location === "server") {
        if (!can(ctx.access, "member.update")) {
          return yield* Effect.fail(Rejection.cases.CannotManageRoles.make(args));
        }

        const memberRank = yield* findMemberRank(tx, args.userId);
        if (Option.isNone(memberRank)) {
          return yield* Effect.fail(Rejection.cases.MissingMember.make({ userId: args.userId }));
        }

        const role = yield* query("Members.grantedRole", {
          schema: Schema.OptionFromUndefinedOr(GrantedRole),
          run: () => tx.run(zql.role.where("id", args.roleId).related("rolePermissions").one()),
        });
        if (Option.isNone(role)) {
          return yield* Effect.fail(Rejection.cases.MissingRole.make({ roleId: args.roleId }));
        }

        const block = roleGrantBlockOf(ctx.access, {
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
    schema: ChangeMemberRole,
    body: function* ({ tx, ctx, args }) {
      if (ctx.location === "server") {
        if (!can(ctx.access, "member.update")) {
          return yield* Effect.fail(Rejection.cases.CannotManageRoles.make(args));
        }

        const memberRank = yield* findMemberRank(tx, args.userId);
        if (Option.isNone(memberRank)) {
          return;
        }

        const role = yield* query("Members.role", {
          schema: Schema.OptionFromUndefinedOr(StoredRole),
          run: () => tx.run(zql.role.where("id", args.roleId).one()),
        });
        if (Option.isNone(role)) {
          return;
        }

        const block = roleChangeBlockOf(ctx.access, { member: memberRank.value, role: role.value });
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

        const memberRank = yield* findMemberRank(tx, args.userId);
        if (Option.isNone(memberRank)) {
          return;
        }

        const block = memberRemovalBlockOf(ctx.access, memberRank.value);
        if (Option.isSome(block)) {
          return yield* Effect.fail(
            Rejection.cases.ProtectedMember.make({ ...args, block: block.value }),
          );
        }
      } else {
        yield* deleteInvitesOfMemberOnClient(tx, args.userId);
      }

      yield* operation("Members.delete", () => tx.mutate.user.delete({ id: args.userId }));
    },
  }),
};

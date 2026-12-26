import type { SyncContext } from "../context.ts";

import { Array, Option, Clock, Effect, Schema } from "effect";

import { RoleId } from "@cs-grenade/contracts/access";
import {
  InviteId,
  inviteExpiresAt,
  InviteLifetime,
  InviteSecretHash,
} from "@cs-grenade/contracts/invites";

import { can, canGiveRoleByInvite } from "../access/access.ts";
import { GrantedRole, roleGrant } from "../access/stored-role.ts";
import { operation, query } from "../database.ts";
import { defineWorkflow } from "../define.ts";
import { rejectExistingId } from "../reject-existing-id.ts";
import { Rejection } from "../rejection.ts";
import { zql } from "../schema.ts";
import { storeInvite } from "./store-invite.ts";

const CreateInvite = Schema.Struct({
  id: InviteId,
  secretHash: InviteSecretHash,
  lifetime: InviteLifetime,
  roleIds: Schema.Array(RoleId),
});

const RevokeInvite = Schema.Struct({ id: InviteId });

const revocableInvites = (ctx: SyncContext) =>
  ctx.location === "client" || can(ctx.access, "invite.delete")
    ? zql.invite
    : zql.invite.where("createdById", ctx.userID);

export const inviteMutators = {
  create: defineWorkflow("Invites.create", {
    schema: CreateInvite,
    body: function* ({ tx, ctx, args }) {
      const roleIds = Array.dedupe(args.roleIds);
      if (ctx.location === "server") {
        if (!can(ctx.access, "invite.create")) {
          return yield* Effect.fail(Rejection.cases.CannotCreateInvite.make({ inviteId: args.id }));
        }

        if (Array.isReadonlyArrayNonEmpty(roleIds)) {
          if (!can(ctx.access, "member.update")) {
            return yield* Effect.fail(
              Rejection.cases.CannotGrantInviteRoles.make({ inviteId: args.id, roleIds }),
            );
          }

          const roles = yield* query("Invites.roles", {
            schema: Schema.Array(GrantedRole),
            run: () => tx.run(zql.role.where("id", "IN", roleIds).related("rolePermissions")),
          });
          const missingRoleIds = Array.difference(
            roleIds,
            Array.map(roles, (role) => role.id),
          );
          if (Array.isReadonlyArrayNonEmpty(missingRoleIds)) {
            return yield* Effect.fail(
              Rejection.cases.MissingInviteRoles.make({
                inviteId: args.id,
                roleIds: missingRoleIds,
              }),
            );
          }

          const forbiddenRoles = Array.filter(
            roles,
            (role) => !canGiveRoleByInvite(ctx.access, roleGrant(role)),
          );
          if (Array.isReadonlyArrayNonEmpty(forbiddenRoles)) {
            return yield* Effect.fail(
              Rejection.cases.InvalidInviteRoles.make({
                inviteId: args.id,
                roleIds: Array.map(forbiddenRoles, (role) => role.id),
              }),
            );
          }
        }
      }

      yield* rejectExistingId(tx, {
        lookup: zql.invite.where("id", args.id).one(),
        onConflict: Rejection.cases.DuplicateInvite.make({ inviteId: args.id }),
      });

      const now = yield* Clock.currentTimeMillis;

      yield* storeInvite(tx, {
        id: args.id,
        secretHash: args.secretHash,
        createdById: ctx.userID,
        expiresAt: inviteExpiresAt(args.lifetime, now),
        createdAt: now,
      });
      for (const roleId of roleIds) {
        yield* operation("Invites.insertRole", () =>
          tx.mutate.inviteRole.insert({ inviteId: args.id, roleId }),
        );
      }
    },
  }),
  revoke: defineWorkflow("Invites.revoke", {
    schema: RevokeInvite,
    body: function* ({ tx, ctx, args }) {
      const invite = yield* query("Invites.revocable", {
        schema: Schema.OptionFromUndefinedOr(Schema.Struct({ id: InviteId })),
        run: () => tx.run(revocableInvites(ctx).where("id", args.id).one()),
      });
      if (Option.isNone(invite)) {
        return;
      }

      yield* operation("Invites.delete", () => tx.mutate.invite.delete({ id: invite.value.id }));
    },
  }),
};

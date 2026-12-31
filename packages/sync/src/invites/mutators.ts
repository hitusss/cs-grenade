import { Array, Option, Clock, Effect, Schema } from "effect";

import { RoleId } from "@cs-grenade/contracts/access";
import { UserId } from "@cs-grenade/contracts/auth";
import {
  InviteId,
  inviteExpirationOf,
  InviteLifetime,
  InviteSecretHash,
} from "@cs-grenade/contracts/invites";

import { can, roleGrantOf } from "../access/access.ts";
import { GrantedRole } from "../access/stored-role.ts";
import { operation, query } from "../database.ts";
import { defineWorkflow } from "../define.ts";
import { rejectExistingId } from "../reject-existing-id.ts";
import { Rejection } from "../rejection.ts";
import { zql } from "../schema.ts";
import { canRevokeInvite } from "./can-revoke-invite.ts";
import { canGiveRoleByInvite } from "./invite-block.ts";
import { storeInvite } from "./store-invite.ts";

const CreateInvite = Schema.Struct({
  id: InviteId,
  secretHash: InviteSecretHash,
  lifetime: InviteLifetime,
  roleIds: Schema.Array(RoleId),
});

const RevokeInvite = Schema.Struct({ id: InviteId });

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
            (role) => !canGiveRoleByInvite(ctx.access, roleGrantOf(role)),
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
        lookup: zql.invite.where("id", args.id),
        onConflict: Rejection.cases.DuplicateInvite.make({ inviteId: args.id }),
      });

      const now = yield* Clock.currentTimeMillis;

      yield* storeInvite(tx, {
        id: args.id,
        secretHash: args.secretHash,
        createdById: ctx.userId,
        expiresAt: Option.getOrNull(inviteExpirationOf(args.lifetime, now)),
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
      const invite = yield* query("Invites.lookup", {
        schema: Schema.OptionFromUndefinedOr(Schema.Struct({ createdById: UserId })),
        run: () => tx.run(zql.invite.where("id", args.id).one()),
      });
      if (Option.isNone(invite)) {
        return;
      }

      if (ctx.location === "server" && !canRevokeInvite(ctx.access, invite.value)) {
        return yield* Effect.fail(Rejection.cases.CannotRevokeInvite.make({ inviteId: args.id }));
      }

      yield* operation("Invites.delete", () => tx.mutate.invite.delete({ id: args.id }));
    },
  }),
};

import type { SyncContext } from "../context.ts";

import { Clock, Schema } from "effect";

import { RoleId } from "@cs-grenade/contracts/access";
import { InviteId, inviteExpiresAt, InviteLifetime } from "@cs-grenade/contracts/invites";

import { can, canGiveRoleByInvite } from "../access/access.ts";
import { GrantedRole, roleGrant } from "../access/load.ts";
import { defineWorkflow } from "../define.ts";
import { operation, query, reject } from "../errors.ts";
import { rejectExistingId } from "../reject-existing-id.ts";
import { zql } from "../schema.ts";

const CreateInvite = Schema.Struct({
  id: InviteId,
  lifetime: InviteLifetime,
  roleIds: Schema.Array(RoleId),
});

const RevokeInvite = Schema.Struct({ id: InviteId });

const revocableInvites = (ctx: SyncContext) =>
  ctx.location === "client" || can(ctx.access, "invite.delete")
    ? zql.invite
    : zql.invite.where("createdById", ctx.userID);

export const inviteMutators = {
  create: defineWorkflow("Invites.create", CreateInvite, function* ({ tx, ctx, args }) {
    const roleIds = [...new Set(args.roleIds)];
    if (ctx.location === "server") {
      if (!can(ctx.access, "invite.create")) return yield* reject("You can't create Invites.");
      if (roleIds.length > 0) {
        if (!can(ctx.access, "member.update"))
          return yield* reject("You can't give Roles to new Members.");
        const roles = yield* query("Invites.roles", Schema.Array(GrantedRole), () =>
          tx.run(zql.role.where("id", "IN", roleIds).related("rolePermissions")),
        );
        if (
          roles.length !== roleIds.length ||
          !roles.every((role) => canGiveRoleByInvite(ctx.access, roleGrant(role)))
        ) {
          return yield* reject(
            "You can only give Roles below your highest Role, with no Permissions you lack.",
          );
        }
      }
    }
    yield* rejectExistingId(
      tx,
      zql.invite.where("id", args.id).one(),
      "An Invite with this id already exists.",
    );
    const now = yield* Clock.currentTimeMillis;
    yield* operation("Invites.insert", () =>
      tx.mutate.invite.insert({
        id: args.id,
        createdById: ctx.userID,
        expiresAt: inviteExpiresAt(args.lifetime, now),
        createdAt: now,
      }),
    );
    for (const roleId of roleIds) {
      yield* operation("Invites.insertRole", () =>
        tx.mutate.inviteRole.insert({ inviteId: args.id, roleId }),
      );
    }
  }),
  revoke: defineWorkflow("Invites.revoke", RevokeInvite, function* ({ tx, ctx, args }) {
    const invite = yield* query(
      "Invites.revocable",
      Schema.UndefinedOr(Schema.Struct({ id: InviteId })),
      () => tx.run(revocableInvites(ctx).where("id", args.id).one()),
    );
    if (invite === undefined) return;
    yield* operation("Invites.delete", () => tx.mutate.invite.delete({ id: invite.id }));
  }),
};

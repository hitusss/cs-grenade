import type { SyncContext } from "../context.ts";

import * as Schema from "effect/Schema";

import { RoleId } from "@cs-grenade/contracts/access";
import { InviteId, inviteExpiresAt, InviteLifetime } from "@cs-grenade/contracts/invites";

import { can, canGiveRoleByInvite, permissionsOf } from "../access/access.ts";
import { defineMutator } from "../define.ts";
import { reject } from "../errors.ts";
import { rejectExistingId } from "../reject-existing-id.ts";
import { zql } from "../schema.ts";

const CreateInvite = Schema.Struct({
  id: InviteId,
  lifetime: InviteLifetime,
  roleIds: Schema.Array(RoleId),
});

const RevokeInvite = Schema.Struct({ id: Schema.String });

const revocableInvites = (ctx: SyncContext) =>
  ctx.location === "client" || can(ctx.access, "invite.delete")
    ? zql.invite
    : zql.invite.where("createdById", ctx.userID);

export const inviteMutators = {
  create: defineMutator(Schema.toStandardSchemaV1(CreateInvite), async ({ tx, ctx, args }) => {
    const roleIds = [...new Set(args.roleIds)];
    if (ctx.location === "server") {
      if (!can(ctx.access, "invite.create")) reject("You can't create Invites.");
      if (roleIds.length > 0) {
        if (!can(ctx.access, "member.update")) reject("You can't give Roles to new Members.");
        const roles = await tx.run(zql.role.where("id", "IN", roleIds).related("rolePermissions"));
        const grantable = roles.filter((role) =>
          canGiveRoleByInvite(ctx.access, { ...role, permissions: permissionsOf(role) }),
        );
        if (grantable.length !== roleIds.length) {
          reject("You can only give Roles below your highest Role, with no Permissions you lack.");
        }
      }
    }
    await rejectExistingId(
      tx,
      zql.invite.where("id", args.id).one(),
      "An Invite with this id already exists.",
    );
    const now = Date.now();
    await tx.mutate.invite.insert({
      id: args.id,
      createdById: ctx.userID,
      expiresAt: inviteExpiresAt(args.lifetime, now),
      createdAt: now,
    });
    for (const roleId of roleIds) {
      await tx.mutate.inviteRole.insert({ inviteId: args.id, roleId });
    }
  }),

  revoke: defineMutator(Schema.toStandardSchemaV1(RevokeInvite), async ({ tx, ctx, args }) => {
    const invite = await tx.run(revocableInvites(ctx).where("id", args.id).one());
    if (invite === undefined) return;
    await tx.mutate.invite.delete({ id: invite.id });
  }),
};

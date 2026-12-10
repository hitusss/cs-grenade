import { readable } from "../access/guards.ts";
import { defineQuery } from "../define.ts";
import { zql } from "../schema.ts";

export const inviteQueries = {
  list: defineQuery(({ ctx }) =>
    (readable(ctx, "invite.read") ? zql.invite : zql.invite.where("createdById", ctx.userID))
      .related("inviteRoles", (inviteRole) => inviteRole.related("role"))
      .related("createdBy")
      .orderBy("createdAt", "desc"),
  ),
};

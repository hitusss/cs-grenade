import { nothing, readable } from "../access/guards.ts";
import { defineQuery } from "../define.ts";
import { zql } from "../schema.ts";

export const inviteQueries = {
  list: defineQuery(({ ctx }) =>
    (readable(ctx, "invite.read") ? zql.invite : nothing.invite())
      .related("inviteRoles", (inviteRole) => inviteRole.related("role"))
      .related("createdBy")
      .orderBy("createdAt", "desc"),
  ),
};

import { readable, nothing } from "../access/guards.ts";
import { defineQuery } from "../define.ts";
import { zql } from "../schema.ts";

export const memberQueries = {
  list: defineQuery(({ ctx }) =>
    (readable(ctx, "member.read") ? zql.user : nothing.user())
      .related("memberRoles", (memberRole) => memberRole.related("role"))
      .orderBy("name", "asc"),
  ),
};

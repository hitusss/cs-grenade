import { readable, nothing } from "../access/guards.ts";
import { defineQuery } from "../define.ts";
import { zql } from "../schema.ts";

export const roleQueries = {
  list: defineQuery(({ ctx }) =>
    (readable(ctx, "role.read") ? zql.role : nothing.role())
      .related("rolePermissions")
      .orderBy("rank", "desc"),
  ),
};

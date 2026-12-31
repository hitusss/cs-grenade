import { defineQuery } from "../define.ts";
import { instanceQuery, rolesOfMember } from "./load-access.ts";

export const accessQueries = {
  instance: defineQuery(() => instanceQuery),
  viewerRoles: defineQuery(({ ctx }) => rolesOfMember(ctx.userId)),
};

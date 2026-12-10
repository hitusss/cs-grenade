import { defineQuery } from "../define.ts";
import { instanceQuery, rolesOfMember } from "./load.ts";

export const accessQueries = {
  instance: defineQuery(() => instanceQuery),
  viewerRoles: defineQuery(({ ctx }) => rolesOfMember(ctx.userID)),
};

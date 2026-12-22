import type { Access } from "../access/access.ts";

import { can } from "../access/access.ts";

export const canChangeGrenadeLineup = (
  access: Access,
  {
    grenadeLineup,
    permission,
  }: {
    readonly grenadeLineup: { readonly createdById: string | null };
    readonly permission: "grenadeLineup.update" | "grenadeLineup.delete";
  },
): boolean =>
  can(access, permission) ||
  (grenadeLineup.createdById === access.userID && can(access, "grenadeLineup.create"));

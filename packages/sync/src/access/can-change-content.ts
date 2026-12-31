import type { Access } from "./access.ts";

import { can } from "./access.ts";

type Content = "map" | "grenadeLineup" | "tactic";

export const canChangeContent = (
  access: Access,
  {
    content,
    action,
    createdById,
  }: {
    readonly content: Content;
    readonly action: "update" | "delete";
    readonly createdById: string | null;
  },
): boolean =>
  can(access, `${content}.${action}`) ||
  (createdById === access.userId && can(access, `${content}.create`));

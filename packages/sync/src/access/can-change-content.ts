import type { Access } from "./access.ts";

import { Option } from "effect";

import { can } from "./access.ts";

export type Content = "map" | "grenadeLineup" | "tactic";

export const canChangeContent = (
  access: Access,
  {
    content,
    action,
    createdById,
  }: {
    readonly content: Content;
    readonly action: "update" | "delete";
    readonly createdById: Option.Option<string>;
  },
): boolean =>
  can(access, `${content}.${action}`) ||
  (Option.contains(createdById, access.userId) && can(access, `${content}.create`));

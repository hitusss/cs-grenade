import type { Access } from "../access/access.ts";

import { Array, Option } from "effect";

import { canChangeContent } from "../access/can-change-content.ts";

interface Added {
  readonly createdById: string | null;
}

const canDelete = (access: Access, content: "map" | "grenadeLineup" | "tactic", added: Added) =>
  canChangeContent(access, {
    content,
    action: "delete",
    createdById: Option.fromNullishOr(added.createdById),
  });

export const canDeleteMap = (
  access: Access,
  {
    map,
    grenadeLineups,
    tactics,
  }: {
    readonly map: Added;
    readonly grenadeLineups: ReadonlyArray<Added>;
    readonly tactics: ReadonlyArray<Added>;
  },
): boolean =>
  canDelete(access, "map", map) &&
  Array.every(grenadeLineups, (grenadeLineup) =>
    canDelete(access, "grenadeLineup", grenadeLineup),
  ) &&
  Array.every(tactics, (tactic) => canDelete(access, "tactic", tactic));

import type { Access } from "../access/access.ts";

import { Array } from "effect";

import { canChangeContent } from "../access/can-change-content.ts";

interface Added {
  readonly createdById: string | null;
}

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
  canChangeContent(access, { content: "map", action: "delete", createdById: map.createdById }) &&
  Array.every(grenadeLineups, ({ createdById }) =>
    canChangeContent(access, { content: "grenadeLineup", action: "delete", createdById }),
  ) &&
  Array.every(tactics, ({ createdById }) =>
    canChangeContent(access, { content: "tactic", action: "delete", createdById }),
  );

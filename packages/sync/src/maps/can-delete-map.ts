import type { Access } from "../access/access.ts";
import type { Content } from "../access/can-change-content.ts";

import { Array, Option } from "effect";

import { canChangeContent } from "../access/can-change-content.ts";

interface Added {
  readonly createdById: string | null;
}

const canDelete = (
  access: Access,
  { content, createdById }: Added & { readonly content: Content },
) =>
  canChangeContent(access, {
    content,
    action: "delete",
    createdById: Option.fromNullishOr(createdById),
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
  canDelete(access, { content: "map", createdById: map.createdById }) &&
  Array.every(grenadeLineups, ({ createdById }) =>
    canDelete(access, { content: "grenadeLineup", createdById }),
  ) &&
  Array.every(tactics, ({ createdById }) => canDelete(access, { content: "tactic", createdById }));

import type { Permission } from "@cs-grenade/contracts/access";

import { Array } from "effect";

import { everyoneRoleId } from "@cs-grenade/contracts/access";

import {
  can,
  outranksRole,
  type Access,
  type RankedRole,
  type RoleRank,
} from "../access/access.ts";

export const canChangePermissions = (
  access: Access,
  {
    before,
    after,
  }: { readonly before: ReadonlyArray<Permission>; readonly after: ReadonlyArray<Permission> },
): boolean => {
  const previous = new globalThis.Set(before);
  const next = new globalThis.Set(after);
  const changed = Array.filter(
    [...previous, ...next],
    (permission) => previous.has(permission) !== next.has(permission),
  );

  return Array.every(changed, (permission) => can(access, permission));
};

export const canEditRole = (access: Access, role: RoleRank): boolean =>
  can(access, "role.update") && outranksRole(access, role);

export const canDeleteRole = (access: Access, role: RankedRole): boolean =>
  can(access, "role.delete") && role.id !== everyoneRoleId && outranksRole(access, role);

import type { Permission, RoleColor } from "@cs-grenade/contracts/access";
import type { Role, RolePermission } from "@cs-grenade/sync";

import { Array, Equal, Option, Schema } from "effect";

import { RoleName } from "@cs-grenade/contracts/access";

interface Draft {
  readonly name: string;
  readonly color: Option.Option<string>;
  readonly permissions: ReadonlyArray<Permission>;
}

export type RoleEdits = Partial<Draft>;

export interface RoleChanges {
  readonly name?: string;
  readonly color?: typeof RoleColor.Type;
  readonly permissions?: ReadonlyArray<Permission>;
}

export function editRole(
  role: Role & { readonly rolePermissions: ReadonlyArray<RolePermission> },
  edits: RoleEdits,
) {
  const saved = Array.map(role.rolePermissions, ({ permission }) => permission);
  const draft: Draft = {
    name: role.name,
    color: Option.fromNullishOr(role.color),
    permissions: saved,
    ...edits,
  };
  const nextName = draft.name.trim();
  const samePermissions =
    draft.permissions.length === saved.length &&
    Array.every(draft.permissions, (permission) => Array.contains(saved, permission));
  const changes: RoleChanges = {
    ...(nextName !== role.name ? { name: nextName } : {}),
    ...(!Equal.equals(draft.color, Option.fromNullishOr(role.color))
      ? { color: Option.getOrNull(draft.color) }
      : {}),
    ...(samePermissions ? {} : { permissions: draft.permissions }),
  };

  return {
    draft,
    changes,
    dirty: Array.isReadonlyArrayNonEmpty(Object.keys(changes)),
    valid: Schema.is(RoleName)(nextName),
  };
}

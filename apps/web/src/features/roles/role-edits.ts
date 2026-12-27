import type { Permission, RoleColor } from "@cs-grenade/contracts/access";
import type { Role, RolePermission } from "@cs-grenade/sync";

import { Array, Equal, Option, Schema, Struct } from "effect";

interface Draft {
  readonly name: string;
  readonly color: Option.Option<string>;
  readonly permissions: ReadonlyArray<Permission>;
}

export type RoleEdits = { readonly [Field in keyof Draft]?: Draft[Field] | undefined };

export const EditedRoleName = Schema.UndefinedOr(Schema.String).check(
  Schema.makeFilter(
    (name: string | undefined) =>
      name === undefined || name.trim() !== "" || "The Role name is missing. Enter a name.",
  ),
);

export interface RoleChanges {
  readonly name?: string;
  readonly color?: RoleColor;
  readonly permissions?: ReadonlyArray<Permission>;
}

const samePermissions = (left: ReadonlyArray<Permission>, right: ReadonlyArray<Permission>) =>
  left.length === right.length &&
  Array.every(left, (permission) => Array.contains(right, permission));

export const editsAfterSave = (
  { name, color, permissions }: RoleEdits,
  saved: RoleEdits,
): RoleEdits => ({
  ...(name === undefined || name.trim() === saved.name?.trim() ? {} : { name }),
  ...(color === undefined || Equal.equals(color, saved.color) ? {} : { color }),
  ...(permissions === undefined ||
  (saved.permissions !== undefined && samePermissions(permissions, saved.permissions))
    ? {}
    : { permissions }),
});

export function editRole(
  role: Role & { readonly rolePermissions: ReadonlyArray<RolePermission> },
  edits: RoleEdits,
) {
  const saved = Array.map(role.rolePermissions, ({ permission }) => permission);
  const draft: Draft = {
    name: edits.name ?? role.name,
    color: edits.color ?? Option.fromNullishOr(role.color),
    permissions: edits.permissions ?? saved,
  };
  const nextName = draft.name.trim();
  const changes: RoleChanges = {
    ...(nextName !== role.name ? { name: nextName } : {}),
    ...(!Equal.equals(draft.color, Option.fromNullishOr(role.color))
      ? { color: Option.getOrNull(draft.color) }
      : {}),
    ...(samePermissions(draft.permissions, saved) ? {} : { permissions: draft.permissions }),
  };

  return {
    draft,
    changes,
    dirty: Array.isReadonlyArrayNonEmpty(Struct.keys(changes)),
  };
}

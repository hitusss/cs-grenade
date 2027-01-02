import type { Permission, PermissionChanges } from "@cs-grenade/contracts/access";
import type { RoleColor } from "@cs-grenade/contracts/roles";

import { Array, Equal, Option, Record, Schema, Struct } from "effect";

import { maxRoleNameLength, RoleName } from "@cs-grenade/contracts/roles";
import { permissionsOf } from "@cs-grenade/sync";

import { checkName } from "@/lib/text-check";

export interface RoleEdits {
  readonly name?: string | undefined;
  readonly color?: Option.Option<string> | undefined;
  readonly permissions?: PermissionChanges | undefined;
}

const checkRoleName = checkName("Role", { schema: RoleName, maxLength: maxRoleNameLength });

export const EditedRoleName = Schema.UndefinedOr(Schema.String).check(
  Schema.makeFilter((name: string | undefined) => name === undefined || checkRoleName(name)),
);

export interface RoleChanges {
  readonly name?: string;
  readonly color?: RoleColor;
  readonly permissions?: PermissionChanges;
}

export const noPermissionChanges: PermissionChanges = { added: [], removed: [] };

const isUnchanged = ({ added, removed }: PermissionChanges) =>
  Array.isReadonlyArrayEmpty(added) && Array.isReadonlyArrayEmpty(removed);

export const nextPermissionChangesOf = (
  { added, removed }: PermissionChanges,
  {
    permission,
    on,
    saved,
  }: {
    readonly permission: Permission;
    readonly on: boolean;
    readonly saved: ReadonlyArray<Permission>;
  },
): PermissionChanges => {
  const otherAdded = Array.difference(added, [permission]);
  const otherRemoved = Array.difference(removed, [permission]);

  if (on === Array.contains(saved, permission)) {
    return { added: otherAdded, removed: otherRemoved };
  }

  return on
    ? { added: [...otherAdded, permission], removed: otherRemoved }
    : { added: otherAdded, removed: [...otherRemoved, permission] };
};

const unsavedPermissionsOf = ({
  edited,
  saved,
}: {
  readonly edited: PermissionChanges;
  readonly saved: PermissionChanges;
}): PermissionChanges => ({
  added: Array.difference(edited.added, saved.added),
  removed: Array.difference(edited.removed, saved.removed),
});

export const editsAfterSave = ({
  edits: { name, color, permissions = noPermissionChanges },
  saved,
}: {
  readonly edits: RoleEdits;
  readonly saved: RoleEdits;
}): RoleEdits => {
  const unsavedPermissions = unsavedPermissionsOf({
    edited: permissions,
    saved: saved.permissions ?? noPermissionChanges,
  });

  return {
    ...(name === undefined || name.trim() === saved.name?.trim() ? {} : { name }),
    ...(color === undefined || Equal.equals(color, saved.color) ? {} : { color }),
    ...(isUnchanged(unsavedPermissions) ? {} : { permissions: unsavedPermissions }),
  };
};

interface SavedRole {
  readonly id: string;
  readonly name: string;
  readonly color: string | null;
  readonly rolePermissions: ReadonlyArray<{ readonly permission: string }>;
}

export const editedRoleOf = (role: SavedRole, edits: RoleEdits) => {
  const saved = permissionsOf(role);
  const edited = edits.permissions ?? noPermissionChanges;
  const permissions: PermissionChanges = {
    added: Array.difference(edited.added, saved),
    removed: Array.intersection(edited.removed, saved),
  };
  const draft = {
    name: edits.name ?? role.name,
    color: edits.color ?? Option.fromNullishOr(role.color),
    permissions: [...Array.difference(saved, permissions.removed), ...permissions.added],
  };
  const nextName = draft.name.trim();
  const changes: RoleChanges = {
    ...(nextName !== role.name ? { name: nextName } : {}),
    ...(!Equal.equals(draft.color, Option.fromNullishOr(role.color))
      ? { color: Option.getOrNull(draft.color) }
      : {}),
    ...(isUnchanged(permissions) ? {} : { permissions }),
  };

  return {
    saved,
    draft,
    changes,
    dirty: Array.isReadonlyArrayNonEmpty(Struct.keys(changes)),
  };
};

export const hasUnsavedEdits = (
  roles: ReadonlyArray<SavedRole>,
  editsByRoleId: globalThis.Record<string, RoleEdits>,
): boolean =>
  Array.some(roles, (role) =>
    Option.exists(Record.get(editsByRoleId, role.id), (edits) => editedRoleOf(role, edits).dirty),
  );

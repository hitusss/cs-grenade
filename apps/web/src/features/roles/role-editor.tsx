import { TrashIcon, TriangleAlertIcon } from "lucide-react";
import { useId, useState } from "react";

import { everyoneRoleId, type Permission } from "@cs-grenade/contracts";
import {
  can,
  canChangePermissions,
  canDeleteRole,
  canEditRole,
  type Access,
  type Role,
  type RolePermission,
} from "@cs-grenade/sync";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { permissionGroups } from "./permission-catalog";
import { defaultRoleColor } from "./role-badge";

const swatches = [
  "#1abc9c",
  "#2ecc71",
  "#3498db",
  "#9b59b6",
  "#e91e63",
  "#f1c40f",
  "#e67e22",
  "#e74c3c",
  "#95a5a6",
  "#607d8b",
] as const;

interface Draft {
  readonly name: string;
  readonly color: string | null;
  readonly permissions: ReadonlyArray<Permission>;
}

export interface RoleChanges {
  readonly name?: string;
  readonly color?: string | null;
  readonly permissions?: ReadonlyArray<Permission>;
}

const samePermissions = (a: ReadonlyArray<string>, b: ReadonlyArray<string>) =>
  a.length === b.length && a.every((permission) => b.includes(permission));

export function RoleEditor({
  role,
  access,
  onSave,
  onDelete,
}: {
  role: Role & { readonly rolePermissions: ReadonlyArray<RolePermission> };
  access: Access;
  onSave: (changes: RoleChanges) => void;
  onDelete: () => void;
}) {
  const nameId = useId();
  const [edits, setEdits] = useState<Partial<Draft>>({});
  const saved: Draft = {
    name: role.name,
    color: role.color,
    permissions: role.rolePermissions.map((granted) => granted.permission),
  };
  const draft: Draft = { ...saved, ...edits };
  const isEveryone = role.id === everyoneRoleId;
  const editable = canEditRole(access, role);
  const name = draft.name.trim();

  const changes: RoleChanges = {
    ...(name !== saved.name ? { name } : {}),
    ...(draft.color !== saved.color ? { color: draft.color } : {}),
    ...(samePermissions(draft.permissions, saved.permissions)
      ? {}
      : { permissions: draft.permissions }),
  };
  const dirty = Object.keys(changes).length > 0;
  const valid = name.length > 0 && name.length <= 100;

  const toggle = (permission: Permission, on: boolean) =>
    setEdits((current) => {
      const permissions = (current.permissions ?? saved.permissions).filter(
        (held) => held !== permission,
      );
      return { ...current, permissions: on ? [...permissions, permission] : permissions };
    });

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between gap-4">
        <h2 className="truncate text-lg font-semibold">Edit role — {role.name}</h2>
        {canDeleteRole(access, role) && (
          <AlertDialog>
            <AlertDialogTrigger render={<Button variant="destructive" size="sm" />}>
              <TrashIcon /> Delete Role
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Delete {role.name}?</AlertDialogTitle>
                <AlertDialogDescription>
                  Members who have it lose the Permissions it grants. This can’t be undone.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction variant="destructive" onClick={onDelete}>
                  Delete Role
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        )}
      </div>

      {!editable && (
        <p className="text-sm text-muted-foreground">
          {can(access, "role.update")
            ? "You can only edit Roles below your highest Role."
            : "You can view this Role, but not edit it."}
        </p>
      )}

      {!isEveryone && (
        <section className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor={nameId}>Role name</Label>
            <Input
              id={nameId}
              value={draft.name}
              maxLength={100}
              disabled={!editable}
              aria-invalid={!valid}
              onChange={(event) => setEdits({ ...edits, name: event.target.value })}
            />
          </div>
          <fieldset className="flex flex-col gap-2" disabled={!editable}>
            <legend className="mb-2 text-xs font-medium">Role color</legend>
            <div className="flex flex-wrap items-center gap-2">
              <Swatch
                color={null}
                selected={draft.color === null}
                onSelect={() => setEdits({ ...edits, color: null })}
              />
              {swatches.map((color) => (
                <Swatch
                  key={color}
                  color={color}
                  selected={draft.color === color}
                  onSelect={() => setEdits({ ...edits, color })}
                />
              ))}
              <label className="flex items-center gap-2 text-xs text-muted-foreground">
                <input
                  type="color"
                  aria-label="Custom color"
                  className="size-7 cursor-pointer rounded-md border border-border bg-transparent disabled:cursor-not-allowed"
                  value={draft.color ?? defaultRoleColor}
                  onChange={(event) =>
                    setEdits({ ...edits, color: event.target.value.toLowerCase() })
                  }
                />
                Custom
              </label>
            </div>
          </fieldset>
        </section>
      )}

      <section className="flex flex-col gap-6" aria-label="Permissions">
        {isEveryone && (
          <p className="text-sm text-muted-foreground">
            Every Member has @everyone. Its Permissions apply to all of them.
          </p>
        )}
        {permissionGroups.map((group) => (
          <div key={group.title} className="flex flex-col gap-1">
            <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
              {group.title} permissions
            </h3>
            <ul className="flex flex-col divide-y divide-border">
              {group.permissions.map((info) => {
                const on = draft.permissions.includes(info.permission);
                const changeable = editable && canChangePermissions(access, [], [info.permission]);
                return (
                  <li key={info.permission} className="flex items-start gap-4 py-3">
                    <div className="flex flex-1 flex-col gap-0.5">
                      <span className="text-sm font-medium">{info.label}</span>
                      <span className="text-xs text-muted-foreground">{info.description}</span>
                    </div>
                    <Switch
                      aria-label={info.label}
                      checked={on}
                      disabled={!changeable}
                      onCheckedChange={(checked) => toggle(info.permission, checked)}
                    />
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </section>

      {dirty && (
        <div
          role="region"
          aria-label="Unsaved changes"
          className="sticky bottom-4 flex items-center justify-between gap-4 rounded-lg bg-popover p-3 shadow-lg ring-1 ring-foreground/10"
        >
          <span className="flex items-center gap-2 text-sm">
            <TriangleAlertIcon className="size-4 text-amber-500" />
            Careful — you have unsaved changes!
          </span>
          <div className="flex gap-2">
            <Button variant="ghost" onClick={() => setEdits({})}>
              Reset
            </Button>
            <Button
              disabled={!valid}
              onClick={() => {
                onSave(changes);
                setEdits({});
              }}
            >
              Save changes
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function Swatch({
  color,
  selected,
  onSelect,
}: {
  color: string | null;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={color === null ? "Default color" : `Color ${color}`}
      aria-pressed={selected}
      onClick={onSelect}
      className={cn(
        "size-7 rounded-md border border-border disabled:cursor-not-allowed disabled:opacity-50",
        selected && "ring-2 ring-ring ring-offset-2 ring-offset-background",
      )}
      style={{ backgroundColor: color ?? defaultRoleColor }}
    />
  );
}

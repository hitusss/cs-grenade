import { useForm, useStore } from "@tanstack/react-form";
import { Array, Option, Schema } from "effect";
import { TrashIcon, TriangleAlertIcon } from "lucide-react";
import { useId } from "react";

import { everyoneRoleId, type Permission } from "@cs-grenade/contracts/access";
import {
  can,
  canChangePermissions,
  canDeleteRole,
  canEditRole,
  permissionsImplying,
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
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { invalidOf } from "@/lib/form";
import { cn } from "@/lib/utils";
import { permissionGroups, permissionLabelOf, type PermissionInfo } from "./permission-catalog";
import { defaultRoleColor } from "./role-badge";
import {
  EditedRoleName,
  editRole,
  editsAfterSave,
  type RoleChanges,
  type RoleEdits,
} from "./role-edits";

const nameValidator = Schema.toStandardSchemaV1(EditedRoleName);

const noEdits: RoleEdits = {};

const listFormat = new Intl.ListFormat("en");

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

export function RoleEditor({
  role,
  access,
  onSave,
  onDelete,
}: {
  role: Role & { readonly rolePermissions: ReadonlyArray<RolePermission> };
  access: Access;
  onSave: (save: { readonly changes: RoleChanges; readonly onSaved: () => void }) => void;
  onDelete: () => void;
}) {
  const nameId = useId();
  const form = useForm({
    defaultValues: noEdits,
    onSubmit: ({ value }) =>
      onSave({ changes: editRole(role, value).changes, onSaved: () => clearSaved(value) }),
  });
  const { draft, dirty } = editRole(
    role,
    useStore(form.store, ({ values }) => values),
  );
  const canSubmit = useStore(form.store, (state) => state.canSubmit);
  const isEveryone = role.id === everyoneRoleId;
  const editable = canEditRole(access, role);

  const clearSaved = (saved: RoleEdits) => {
    const nextEdits = editsAfterSave(form.state.values, saved);
    form.setFieldValue("name", nextEdits.name);
    form.setFieldValue("color", nextEdits.color);
    form.setFieldValue("permissions", nextEdits.permissions);
  };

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

      <form
        noValidate
        className="flex flex-col gap-6"
        onSubmit={(event) => {
          event.preventDefault();
          if (editable && dirty) {
            void form.handleSubmit();
          }
        }}
      >
        {!isEveryone && (
          <section className="flex flex-col gap-4">
            <form.Field
              name="name"
              validators={{ onMount: nameValidator, onChange: nameValidator }}
            >
              {(field) => {
                const invalid = invalidOf(field.state.meta);
                return (
                  <Field data-invalid={invalid}>
                    <FieldLabel htmlFor={nameId}>Role name</FieldLabel>
                    <Input
                      id={nameId}
                      value={draft.name}
                      maxLength={100}
                      disabled={!editable}
                      aria-invalid={invalid}
                      onBlur={field.handleBlur}
                      onChange={(event) => field.handleChange(event.target.value)}
                    />
                    {invalid && <FieldError errors={field.state.meta.errors} />}
                  </Field>
                );
              }}
            </form.Field>
            <form.Field name="color">
              {(field) => (
                <FieldSet className="gap-2" disabled={!editable}>
                  <FieldLegend variant="label">Role color</FieldLegend>
                  <div className="flex flex-wrap items-center gap-2">
                    <Swatch
                      color={null}
                      selected={Option.isNone(draft.color)}
                      onSelect={() => field.handleChange(Option.none())}
                    />
                    {Array.map(swatches, (color) => (
                      <Swatch
                        key={color}
                        color={color}
                        selected={Option.contains(draft.color, color)}
                        onSelect={() => field.handleChange(Option.some(color))}
                      />
                    ))}
                    <label className="flex items-center gap-2 text-xs text-muted-foreground">
                      <input
                        type="color"
                        aria-label="Custom color"
                        className="size-7 cursor-pointer rounded-md border border-border bg-transparent disabled:cursor-not-allowed"
                        value={Option.getOrElse(draft.color, () => defaultRoleColor)}
                        onBlur={field.handleBlur}
                        onChange={(event) =>
                          field.handleChange(Option.some(event.target.value.toLowerCase()))
                        }
                      />
                      Custom
                    </label>
                  </div>
                </FieldSet>
              )}
            </form.Field>
          </section>
        )}

        <form.Field name="permissions">
          {(field) => (
            <section className="flex flex-col gap-6" aria-label="Permissions">
              {isEveryone && (
                <p className="text-sm text-muted-foreground">
                  Every Member has @everyone. Its Permissions apply to all of them.
                </p>
              )}
              {Array.map(permissionGroups, (group) => (
                <div key={group.title} className="flex flex-col gap-1">
                  <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                    {group.title} permissions
                  </h3>
                  <ul className="flex flex-col divide-y divide-border">
                    {Array.map(group.permissions, ({ permission, ...info }) => (
                      <PermissionItem
                        key={permission}
                        info={info}
                        on={Array.contains(draft.permissions, permission)}
                        impliedBy={permissionsImplying(permission, draft.permissions)}
                        changeable={
                          editable &&
                          canChangePermissions(access, { before: [], after: [permission] })
                        }
                        onToggle={(on) =>
                          field.handleChange((current) => {
                            const nextPermissions = Array.filter(
                              current ?? draft.permissions,
                              (held) => held !== permission,
                            );

                            return on ? [...nextPermissions, permission] : nextPermissions;
                          })
                        }
                      />
                    ))}
                  </ul>
                </div>
              ))}
            </section>
          )}
        </form.Field>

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
              <Button variant="ghost" onClick={() => form.reset()}>
                Reset
              </Button>
              <Button type="submit" disabled={!editable || !canSubmit}>
                Save changes
              </Button>
            </div>
          </div>
        )}
      </form>
    </div>
  );
}

function PermissionItem({
  info,
  on,
  impliedBy,
  changeable,
  onToggle,
}: {
  info: PermissionInfo;
  on: boolean;
  impliedBy: ReadonlyArray<Permission>;
  changeable: boolean;
  onToggle: (on: boolean) => void;
}) {
  const id = useId();
  const switchId = `${id}-switch`;
  const reasonId = `${id}-reason`;
  const isImplied = Array.isReadonlyArrayNonEmpty(impliedBy);

  return (
    <li className="py-3">
      <Field orientation="horizontal" className="gap-4">
        <FieldContent>
          <FieldLabel htmlFor={switchId} className="text-sm">
            {info.label}
          </FieldLabel>
          <FieldDescription>{info.description}</FieldDescription>
          {isImplied && (
            <FieldDescription id={reasonId} className="font-medium text-foreground">
              Always on with {listFormat.format(Array.map(impliedBy, permissionLabelOf))}.
            </FieldDescription>
          )}
        </FieldContent>
        <Switch
          id={switchId}
          aria-describedby={isImplied ? reasonId : undefined}
          checked={on || isImplied}
          disabled={!changeable || isImplied}
          onCheckedChange={onToggle}
        />
      </Field>
    </li>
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

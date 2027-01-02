import type { RoleEdits } from "./role-edits";

import { useQuery } from "@rocicorp/zero/react";
import { Array, Option } from "effect";
import { PlusIcon, ShieldIcon } from "lucide-react";
import { Activity, useState } from "react";

import { can, canEditRole, queries } from "@cs-grenade/sync";

import { ContentState } from "@/components/content-state";
import { useDiscardChanges } from "@/components/discard-changes";
import { SubmitFailure } from "@/components/submit-failure";
import { Button } from "@/components/ui/button";
import { useAccess } from "@/features/access/access-provider";
import { SettingsPage } from "@/features/settings/settings-page";
import { EmptyResult } from "@/features/sync/empty-result";
import { isComplete } from "@/features/sync/is-complete";
import { useMutate } from "@/features/sync/use-mutate";
import { submitFailed } from "@/lib/submit-status";
import { createRole, deleteRole, reorderRoles, updateRole } from "./role-actions";
import { RoleEditor } from "./role-editor";
import { hasUnsavedEdits } from "./role-edits";
import { RoleList } from "./role-list";

interface OpenedRole {
  readonly id: string;
  readonly name: string;
}

export function RolesPage({
  selectedId,
  onSelect,
}: {
  selectedId: Option.Option<string>;
  onSelect: (roleId: Option.Option<string>) => void;
}) {
  const access = useAccess();
  const [roles, details] = useQuery(queries.roles.list());
  const { optimistic, status } = useMutate();
  const [openedRole, setOpenedRole] = useState(Option.none<OpenedRole>());
  const [deletedByViewer, setDeletedByViewer] = useState(Option.none<string>());
  const [editsByRoleId, setEditsByRoleId] = useState<globalThis.Record<string, RoleEdits>>({});
  const { confirmation } = useDiscardChanges({
    hasChanges: hasUnsavedEdits(roles, editsByRoleId),
    isSaving: false,
  });
  const canCreate = can(access, "role.create");
  const emptyHint = canCreate
    ? "Create a Role to give Members Permissions."
    : "Roles your team creates show up here.";
  const chosenRole = Array.findFirst(roles, (role) => Option.contains(selectedId, role.id));
  const selectedRole = Option.orElse(chosenRole, () => Array.head(roles));

  if (
    Option.isSome(chosenRole) &&
    !Option.exists(
      openedRole,
      ({ id, name }) => id === chosenRole.value.id && name === chosenRole.value.name,
    )
  ) {
    setOpenedRole(Option.some({ id: chosenRole.value.id, name: chosenRole.value.name }));
  }

  const roleDeletedByOther = Option.filter(
    openedRole,
    ({ id }) =>
      Option.isNone(chosenRole) &&
      Option.contains(selectedId, id) &&
      !Option.contains(deletedByViewer, id) &&
      isComplete(details),
  );

  return (
    <SettingsPage
      title="Roles"
      description="Higher Roles outrank lower ones. Members can only manage Roles and Members below their own highest Role."
      allowed={can(access, "role.read")}
      status={status}
      actions={
        canCreate && (
          <Button onClick={() => optimistic(createRole((roleId) => onSelect(Option.some(roleId))))}>
            <PlusIcon /> Create Role
          </Button>
        )
      }
    >
      {Option.isSome(roleDeletedByOther) && (
        <SubmitFailure
          status={submitFailed(
            `The Role “${roleDeletedByOther.value.name}” was deleted while you had it open. Choose another Role.`,
          )}
        />
      )}
      {Option.match(selectedRole, {
        onNone: () => (
          <EmptyResult details={details} loadingLabel="Loading Roles…" subject="Roles">
            <ContentState icon={ShieldIcon} title="No Roles yet" hint={emptyHint} />
          </EmptyResult>
        ),
        onSome: (selected) => (
          <div className="grid gap-6 md:grid-cols-[14rem_minmax(0,1fr)]">
            <RoleList
              roles={roles}
              selectedId={selected.id}
              onSelect={(roleId) => onSelect(Option.some(roleId))}
              movable={(role) => canEditRole(access, role)}
              onReorder={(order) => optimistic(reorderRoles(order))}
            />
            {Array.map(roles, (role) => (
              <Activity key={role.id} mode={role.id === selected.id ? "visible" : "hidden"}>
                <RoleEditor
                  role={role}
                  access={access}
                  onEditsChange={(edits) =>
                    setEditsByRoleId((previous) => ({ ...previous, [role.id]: edits }))
                  }
                  onSave={(save) => optimistic(updateRole(role.id, save))}
                  onDelete={() => {
                    setDeletedByViewer(Option.some(role.id));
                    optimistic(deleteRole(role.id));
                    onSelect(Option.none());
                  }}
                />
              </Activity>
            ))}
          </div>
        ),
      })}
      {confirmation}
    </SettingsPage>
  );
}

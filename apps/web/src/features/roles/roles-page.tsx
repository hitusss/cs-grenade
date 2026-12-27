import { useQuery } from "@rocicorp/zero/react";
import { Array, Option } from "effect";
import { PlusIcon, ShieldIcon } from "lucide-react";
import { Activity } from "react";

import { can, canEditRole, queries } from "@cs-grenade/sync";

import { ContentState } from "@/components/content-state";
import { Button } from "@/components/ui/button";
import { useAccess } from "@/features/access/access-provider";
import { SettingsPage } from "@/features/shell/settings-page";
import { EmptyResult } from "@/features/sync/empty-result";
import { useMutate } from "@/features/sync/use-mutate";
import { createRole, deleteRole, reorderRoles, updateRole } from "./role-actions";
import { RoleEditor } from "./role-editor";
import { RoleList } from "./role-list";

export function RolesPage({
  selectedId,
  onSelect,
}: {
  selectedId: string | undefined;
  onSelect: (roleId: string | undefined) => void;
}) {
  const access = useAccess();
  const [roles, details] = useQuery(queries.roles.list());
  const { optimistic, status } = useMutate();
  const canCreate = can(access, "role.create");
  const emptyHint = canCreate
    ? "Create a Role to give Members Permissions."
    : "Roles your team creates show up here.";
  const selectedRole = Option.orElse(
    Array.findFirst(roles, (role) => role.id === selectedId),
    () => Array.head(roles),
  );

  return (
    <SettingsPage
      title="Roles"
      description="Higher Roles outrank lower ones. Members can only manage Roles and Members below their own highest Role."
      allowed={can(access, "role.read")}
      status={status}
      actions={
        canCreate && (
          <Button onClick={() => optimistic(createRole(onSelect))}>
            <PlusIcon /> Create Role
          </Button>
        )
      }
    >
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
              onSelect={onSelect}
              movable={(role) => canEditRole(access, role)}
              onReorder={(order) => optimistic(reorderRoles(order))}
            />
            {Array.map(roles, (role) => (
              <Activity key={role.id} mode={role.id === selected.id ? "visible" : "hidden"}>
                <RoleEditor
                  role={role}
                  access={access}
                  onSave={(save) => optimistic(updateRole(role.id, save))}
                  onDelete={() => {
                    optimistic(deleteRole(role.id));
                    onSelect(undefined);
                  }}
                />
              </Activity>
            ))}
          </div>
        ),
      })}
    </SettingsPage>
  );
}

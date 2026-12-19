import { useQuery } from "@rocicorp/zero/react";
import { PlusIcon, ShieldIcon } from "lucide-react";

import { can, canEditRole, queries } from "@cs-grenade/sync";

import { ContentState, LoadingState } from "@/components/content-state";
import { Button } from "@/components/ui/button";
import { useAccess } from "@/features/access/access-provider";
import { SettingsPage } from "@/features/shell/settings-page";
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
  const { optimistic, error } = useMutate();
  const selected = roles.find((role) => role.id === selectedId) ?? roles[0];

  return (
    <SettingsPage
      title="Roles"
      description="Higher Roles outrank lower ones. Members can only manage Roles and Members below their own highest Role."
      allowed={can(access, "role.read")}
      error={error}
      actions={
        can(access, "role.create") && (
          <Button onClick={() => optimistic(createRole(onSelect))}>
            <PlusIcon /> Create Role
          </Button>
        )
      }
    >
      {!selected ? (
        details.type === "complete" ? (
          <ContentState
            icon={ShieldIcon}
            title="No Roles yet"
            hint={
              can(access, "role.create")
                ? "Create a Role to give Members Permissions."
                : "Roles your team creates show up here."
            }
          />
        ) : (
          <LoadingState label="Loading Roles…" />
        )
      ) : (
        <div className="grid gap-6 md:grid-cols-[14rem_minmax(0,1fr)]">
          <RoleList
            roles={roles}
            selectedId={selected?.id}
            onSelect={onSelect}
            movable={(role) => canEditRole(access, role)}
            onReorder={(order) => optimistic(reorderRoles(order))}
          />
          <RoleEditor
            key={selected.id}
            role={selected}
            access={access}
            onSave={(changes) => optimistic(updateRole(selected.id, changes))}
            onDelete={() => {
              optimistic(deleteRole(selected.id));
              onSelect(undefined);
            }}
          />
        </div>
      )}
    </SettingsPage>
  );
}

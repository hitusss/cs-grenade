import { createFileRoute } from "@tanstack/react-router";
import { Schema } from "effect";

import { RolesPage } from "@/features/roles/roles-page";
import { settingsNavigation } from "@/features/shell/settings-navigation";

const RolesSearch = Schema.Struct({ role: Schema.optional(Schema.String) });

export const Route = createFileRoute("/_app/settings/roles")({
  validateSearch: Schema.toStandardSchemaV1(RolesSearch),
  staticData: { breadcrumb: settingsNavigation.roles.breadcrumb },
  component: Roles,
});

function Roles() {
  const { role } = Route.useSearch();
  const navigate = Route.useNavigate();

  return (
    <RolesPage
      selectedId={role}
      onSelect={(roleId) => void navigate({ search: (search) => ({ ...search, role: roleId }) })}
    />
  );
}

import { createFileRoute } from "@tanstack/react-router";
import * as Schema from "effect/Schema";

import { RolesPage } from "@/features/roles/roles-page";

const RolesSearch = Schema.Struct({ role: Schema.optional(Schema.String) });

export const Route = createFileRoute("/_app/settings/roles")({
  validateSearch: Schema.toStandardSchemaV1(RolesSearch),
  staticData: { breadcrumb: { group: "Settings", title: "Roles" } },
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

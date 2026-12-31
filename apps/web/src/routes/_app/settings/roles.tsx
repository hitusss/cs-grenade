import { createFileRoute } from "@tanstack/react-router";
import { Option, Schema } from "effect";

import { RolesPage } from "@/features/roles/roles-page";
import { settingsNavigation } from "@/features/settings/settings-navigation";
import { ignoredWhenInvalid } from "@/lib/ignored-when-invalid";

const RolesSearch = Schema.Struct({ role: ignoredWhenInvalid(Schema.String) });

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
      selectedId={Option.fromUndefinedOr(role)}
      onSelect={(roleId) =>
        void navigate({
          search: (search) => ({ ...search, role: Option.getOrUndefined(roleId) }),
          replace: Option.isNone(roleId),
        })
      }
    />
  );
}

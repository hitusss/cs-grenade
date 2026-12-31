import { createFileRoute } from "@tanstack/react-router";

import { InvitesPage } from "@/features/invites/invites-page";
import { settingsNavigation } from "@/features/settings/settings-navigation";

export const Route = createFileRoute("/_app/settings/invites")({
  staticData: { breadcrumb: settingsNavigation.invites.breadcrumb },
  component: InvitesPage,
});

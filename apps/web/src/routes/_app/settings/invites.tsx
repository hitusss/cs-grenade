import { createFileRoute } from "@tanstack/react-router";

import { InvitesPage } from "@/features/invites/invites-page";

export const Route = createFileRoute("/_app/settings/invites")({
  staticData: { breadcrumb: { group: "Settings", title: "Invites" } },
  component: InvitesPage,
});

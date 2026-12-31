import { createFileRoute } from "@tanstack/react-router";

import { MembersPage } from "@/features/members/members-page";
import { settingsNavigation } from "@/features/settings/settings-navigation";

export const Route = createFileRoute("/_app/settings/members")({
  staticData: { breadcrumb: settingsNavigation.members.breadcrumb },
  component: MembersPage,
});

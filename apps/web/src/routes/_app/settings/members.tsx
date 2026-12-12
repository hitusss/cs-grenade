import { createFileRoute } from "@tanstack/react-router";

import { MembersPage } from "@/features/members/members-page";

export const Route = createFileRoute("/_app/settings/members")({
  staticData: { breadcrumb: { group: "Settings", title: "Members" } },
  component: MembersPage,
});

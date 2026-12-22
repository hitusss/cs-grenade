import { createFileRoute } from "@tanstack/react-router";

import { GrenadeLineupsPage } from "@/features/grenade-lineups/grenade-lineups-table";

export const Route = createFileRoute("/_app/grenade-lineups")({
  staticData: { breadcrumb: { title: "Grenade Lineups" } },
  component: GrenadeLineupsPage,
});

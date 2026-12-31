import { createFileRoute } from "@tanstack/react-router";

import { NewTacticPage } from "@/features/tactics/new-tactic-page";

export const Route = createFileRoute("/_app/tactics/new")({
  staticData: { breadcrumb: { title: "Add Tactic" } },
  component: NewTacticPage,
});

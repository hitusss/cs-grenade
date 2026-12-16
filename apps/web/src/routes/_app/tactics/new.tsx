import { createFileRoute } from "@tanstack/react-router";

import { NewTactic } from "@/features/tactics/tactics";

export const Route = createFileRoute("/_app/tactics/new")({
  staticData: { breadcrumb: { title: "Add Tactic" } },
  component: NewTactic,
});

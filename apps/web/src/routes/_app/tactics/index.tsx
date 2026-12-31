import { createFileRoute } from "@tanstack/react-router";

import { TacticsPage } from "@/features/tactics/tactics-page";

export const Route = createFileRoute("/_app/tactics/")({
  component: TacticsPage,
});

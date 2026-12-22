import { createFileRoute } from "@tanstack/react-router";

import { TacticBreadcrumb } from "@/features/tactics/tactic-breadcrumb";
import { TacticDetails } from "@/features/tactics/tactics";

export const Route = createFileRoute("/_app/tactics/$tacticId")({
  staticData: { breadcrumb: { title: <RouteBreadcrumb /> } },
  component: TacticRoute,
});

function TacticRoute() {
  const { tacticId } = Route.useParams();
  return <TacticDetails key={tacticId} tacticId={tacticId} />;
}

function RouteBreadcrumb() {
  const { tacticId } = Route.useParams();

  return <TacticBreadcrumb tacticId={tacticId} />;
}

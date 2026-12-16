import { createFileRoute } from "@tanstack/react-router";

import { TacticDetails } from "@/features/tactics/tactics";

export const Route = createFileRoute("/_app/tactics/$tacticId")({
  component: TacticRoute,
});

function TacticRoute() {
  const { tacticId } = Route.useParams();
  return <TacticDetails key={tacticId} tacticId={tacticId} />;
}

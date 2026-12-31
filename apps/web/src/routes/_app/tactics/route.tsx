import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/tactics")({
  staticData: { breadcrumb: { title: "Tactics" } },
});

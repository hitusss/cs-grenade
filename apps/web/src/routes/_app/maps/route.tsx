import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/maps")({
  staticData: { breadcrumb: { title: "Maps" } },
});

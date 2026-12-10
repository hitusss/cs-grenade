import { createFileRoute } from "@tanstack/react-router";

import { MapsPage } from "@/features/maps/maps-page";

export const Route = createFileRoute("/_app/maps/")({
  component: MapsPage,
});

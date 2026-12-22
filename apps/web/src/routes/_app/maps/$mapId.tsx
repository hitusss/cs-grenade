import { createFileRoute } from "@tanstack/react-router";
import { Schema } from "effect";

import { MapBreadcrumb } from "@/features/maps/map-breadcrumb";
import { MapPage } from "@/features/maps/map-page";
import { MapPageView, opensGrenadeLineup } from "@/features/maps/map-page-view";

export const Route = createFileRoute("/_app/maps/$mapId")({
  validateSearch: Schema.toStandardSchemaV1(MapPageView),
  staticData: { breadcrumb: { title: <RouteBreadcrumb /> } },
  component: MapRoute,
});

function MapRoute() {
  const { mapId } = Route.useParams();
  const view = Route.useSearch();
  const navigate = Route.useNavigate();

  return (
    <MapPage
      key={mapId}
      mapId={mapId}
      view={view}
      onViewChange={(change: MapPageView) =>
        void navigate({
          search: (search) => ({ ...search, ...change }),
          replace: !opensGrenadeLineup(change),
        })
      }
    />
  );
}

function RouteBreadcrumb() {
  const { mapId } = Route.useParams();

  return <MapBreadcrumb mapId={mapId} />;
}

import { createFileRoute } from "@tanstack/react-router";
import * as Schema from "effect/Schema";

import { MapPage } from "@/features/maps/map-page";

const MapSearch = Schema.Struct({ radar: Schema.optional(Schema.String) });

export const Route = createFileRoute("/_app/maps/$mapId")({
  validateSearch: Schema.toStandardSchemaV1(MapSearch),
  component: MapRoute,
});

function MapRoute() {
  const { mapId } = Route.useParams();
  const { radar } = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <MapPage
      key={mapId}
      mapId={mapId}
      radarId={radar}
      onRadarChange={(radarId) =>
        void navigate({ search: (search) => ({ ...search, radar: radarId }), replace: true })
      }
    />
  );
}

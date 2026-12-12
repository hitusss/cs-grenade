import { createFileRoute } from "@tanstack/react-router";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { Grenade, Side } from "@cs-grenade/contracts/grenade-lineups";

import { MapBreadcrumb } from "@/features/maps/map-breadcrumb";
import { MapPage, type MapPageView } from "@/features/maps/map-page";

const lenient = <S extends Schema.Top>(schema: S) =>
  Schema.optional(schema.pipe(Schema.catchDecoding(() => Effect.succeedNone)));

const MapSearch = Schema.Struct({
  radar: Schema.optional(Schema.String),
  side: lenient(Side),
  grenade: lenient(Grenade),
  landingSpot: Schema.optional(Schema.String),
  grenadeLineup: Schema.optional(Schema.String),
});

const isHistoryStep = (change: MapPageView): boolean => change.grenadeLineup !== undefined;

export const Route = createFileRoute("/_app/maps/$mapId")({
  validateSearch: Schema.toStandardSchemaV1(MapSearch),
  staticData: { breadcrumb: { title: MapTitle } },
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
          replace: !isHistoryStep(change),
        })
      }
    />
  );
}

function MapTitle() {
  const { mapId } = Route.useParams();
  return <MapBreadcrumb mapId={mapId} />;
}

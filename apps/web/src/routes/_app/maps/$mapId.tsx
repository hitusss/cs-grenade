import { createFileRoute } from "@tanstack/react-router";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { Grenade, Side } from "@cs-grenade/contracts/grenade-lineups";

import { MapBreadcrumb } from "@/features/maps/map-breadcrumb";
import { MapPage, type MapPageView } from "@/features/maps/map-page";

/** A shared link with a value that no longer makes sense falls back to the default. */
const lenient = <S extends Schema.Top>(schema: S) =>
  Schema.optional(schema.pipe(Schema.catchDecoding(() => Effect.succeedNone)));

const MapSearch = Schema.Struct({
  radar: Schema.optional(Schema.String),
  side: lenient(Side),
  grenade: lenient(Grenade),
  landingSpot: Schema.optional(Schema.String),
  grenadeLineup: Schema.optional(Schema.String),
});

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
          // Opening a guide is a step back can undo; the rest only adjusts the view.
          replace: change.grenadeLineup === undefined,
        })
      }
    />
  );
}

function MapTitle() {
  const { mapId } = Route.useParams();
  return <MapBreadcrumb mapId={mapId} />;
}

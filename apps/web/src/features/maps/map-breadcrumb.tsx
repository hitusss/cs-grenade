import { useQuery } from "@rocicorp/zero/react";

import { queries } from "@cs-grenade/sync";

import { MapLogo } from "./map-logo";

/** A Map's logo and name, for the breadcrumb of its page. */
export function MapBreadcrumb({ mapId }: { mapId: string }) {
  const [map] = useQuery(queries.maps.byId({ id: mapId }));

  if (map === undefined) return null;

  return (
    <>
      <MapLogo mediaId={map.logoMediaId} className="size-5 rounded-sm" />
      <span className="truncate">{map.name}</span>
    </>
  );
}

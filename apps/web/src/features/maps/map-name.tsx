import type { Map } from "@cs-grenade/sync";

import { MapLogo } from "./map-logo";

export function MapName({ map }: { map: Map }) {
  return (
    <span className="flex min-w-0 items-center gap-2">
      <MapLogo mediaId={map.logoMediaId} className="size-6" />
      <span className="truncate">{map.name}</span>
    </span>
  );
}

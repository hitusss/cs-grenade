import type { SyncContext, SyncSchema } from "@cs-grenade/sync";

import { useQuery, useZero } from "@rocicorp/zero/react";
import { useEffect } from "react";

import { can, queries } from "@cs-grenade/sync";

import { useAccess } from "@/features/access/access-provider";
import { preloadImage } from "@/features/media/preload-media";
import { savesData } from "@/features/media/save-data";
import { preloadMapCanvas } from "./map-view";

export function PreloadMaps() {
  const access = useAccess();
  const zero = useZero<SyncSchema, undefined, SyncContext>();
  const canReadMaps = can(access, "map.read");
  const canReadGrenadeLineups = can(access, "grenadeLineup.read");
  const [maps] = useQuery(queries.maps.list());

  useEffect(() => {
    if (!canReadMaps) return;
    void preloadMapCanvas();
  }, [canReadMaps]);

  useEffect(() => {
    if (!canReadMaps || !canReadGrenadeLineups) return;
    const { cleanup } = zero.preload(queries.grenadeLineups.landingSpots());
    return cleanup;
  }, [zero, canReadMaps, canReadGrenadeLineups]);

  useEffect(() => {
    if (!canReadMaps || savesData()) return;
    for (const map of maps) {
      preloadImage(map.logoMediaId);
      for (const radar of map.radars) preloadImage(radar.imageMediaId);
    }
  }, [maps, canReadMaps]);

  return null;
}

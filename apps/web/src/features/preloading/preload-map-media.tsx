import { useQuery } from "@rocicorp/zero/react";
import { useEffect } from "react";

import { can, queries } from "@cs-grenade/sync";

import { useAccess } from "@/features/access/access-provider";
import { preloadMapCanvas } from "@/features/maps/map-view";
import { preloadImage } from "@/features/media/preload-media";
import { savesData } from "@/features/media/save-data";

export function PreloadMapMedia() {
  const access = useAccess();
  const canReadMaps = can(access, "map.read");
  const [maps] = useQuery(queries.maps.list());

  useEffect(() => {
    if (!canReadMaps) {
      return;
    }

    void preloadMapCanvas();
  }, [canReadMaps]);

  useEffect(() => {
    if (!canReadMaps || savesData()) {
      return;
    }

    for (const map of maps) {
      preloadImage(map.logoMediaId);
      for (const radar of map.radars) {
        preloadImage(radar.imageMediaId);
      }
    }
  }, [maps, canReadMaps]);

  return null;
}

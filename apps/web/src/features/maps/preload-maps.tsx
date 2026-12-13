import type { SyncContext, SyncSchema } from "@cs-grenade/sync";

import { useQuery, useZero } from "@rocicorp/zero/react";
import { useEffect } from "react";

import { mediaUrl, type MediaId } from "@cs-grenade/contracts/media";
import { can, queries } from "@cs-grenade/sync";

import { useAccess } from "@/features/access/access-provider";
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
    if (!canReadMaps) return;
    for (const map of maps) {
      preloadImage(map.logoMediaId);
      for (const radar of map.radars) preloadImage(radar.imageMediaId);
    }
  }, [maps, canReadMaps]);

  return null;
}

const preloadedImages = new Map<MediaId, HTMLImageElement>();

function preloadImage(mediaId: MediaId) {
  if (preloadedImages.has(mediaId)) return;
  const image = new Image();
  image.decoding = "async";
  image.fetchPriority = "low";
  image.src = mediaUrl(mediaId);
  preloadedImages.set(mediaId, image);
}

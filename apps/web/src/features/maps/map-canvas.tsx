import type { MapViewProps } from "./map-view";

import { Option } from "effect";
import L from "leaflet";
import { Suspense, useState } from "react";
import { ImageOverlay, MapContainer } from "react-leaflet";

import { cn } from "@/lib/utils";
import { RadarImageStatus } from "./radar-image-status";
import { boundsOf } from "./radar-space";
import { RadarSpaceContext } from "./radar-space-context";
import { RadarSwitch } from "./radar-switch";
import { useFitRadar, zoomSnap } from "./use-fit-radar";
import { usePickPoint } from "./use-pick-point";
import { RadarImage, useRadarImage } from "./use-radar-image";
import { shownRadarOf } from "./viewed-radar";
import { ZoomControls } from "./zoom-controls";

import "leaflet/dist/leaflet.css";

export function MapCanvas({
  radars,
  radarId: shownRadarId,
  onRadarChange,
  overlays,
  onPointSelect,
  placingMarker = false,
}: Omit<MapViewProps, "className">) {
  const [map, setMap] = useState<L.Map | null>(null);
  const [ownRadarId, setOwnRadarId] = useState(Option.none<string>());
  const selectedRadar = shownRadarOf(radars, shownRadarId ?? Option.getOrUndefined(ownRadarId));
  const { image, retry } = useRadarImage(selectedRadar);
  const space = RadarImage.guards.Ready(image) ? Option.some(image.space) : Option.none();

  const showRadar = (radarId: string) => {
    setOwnRadarId(Option.some(radarId));
    onRadarChange?.(radarId);
  };

  const fit = useFitRadar(map, space);
  usePickPoint(map, { radar: selectedRadar, space, onPointSelect });

  if (Option.isNone(selectedRadar)) {
    return (
      <p className="absolute inset-0 grid place-items-center text-sm text-neutral-400">
        This Map has no Radar yet.
      </p>
    );
  }

  const radar = selectedRadar.value;

  return (
    <div className="absolute inset-0">
      <MapContainer
        ref={setMap}
        crs={L.CRS.Simple}
        center={[0, 0]}
        zoom={0.9}
        zoomSnap={zoomSnap}
        zoomDelta={0.5}
        wheelPxPerZoomLevel={120}
        zoomControl={false}
        attributionControl={false}
        maxBoundsViscosity={1}
        className={cn(
          "size-full rounded-lg border-4 bg-transparent! outline-none",
          placingMarker && "[&.leaflet-grab]:cursor-crosshair",
        )}
      >
        {Option.isSome(space) && (
          // Keyed, since react-leaflet never updates the image's alt text.
          // https://github.com/PaulLeCam/react-leaflet/blob/v5.0.0/packages/react-leaflet/src/ImageOverlay.tsx
          <ImageOverlay
            key={radar.id}
            url={radar.imageUrl}
            bounds={boundsOf(space.value)}
            alt={radar.name}
          />
        )}
        {Option.isSome(space) && overlays !== undefined && (
          <RadarSpaceContext value={space.value}>
            <Suspense fallback={null}>{overlays(radar.id)}</Suspense>
          </RadarSpaceContext>
        )}
      </MapContainer>
      <RadarImageStatus name={radar.name} image={image} onRetry={retry} />
      {radars.length > 1 && <RadarSwitch radars={radars} radar={radar} onChange={showRadar} />}
      <ZoomControls map={map} ready={Option.isSome(space)} onFit={fit} />
    </div>
  );
}

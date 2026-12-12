import type { MapViewProps, ViewedRadar } from "./map-view";

import L from "leaflet";
import { ChevronDownIcon, ChevronUpIcon, MinusIcon, PlusIcon, ScanIcon } from "lucide-react";
import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { ImageOverlay, MapContainer } from "react-leaflet";

import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import {
  boundsOf,
  radarPointOf,
  radarSpaceOf,
  RadarSpaceContext,
  type RadarSpace,
} from "./radar-space";

import "leaflet/dist/leaflet.css";

const zoomSnap = 0.25;

/**
 * The zoom that fits the whole Radar in view. (Leaflet's `getBoundsZoom` would clamp
 * it to the current zoom limits, which this sets.) In the simple CRS, zoom 0 draws one
 * unit per pixel and each level doubles that.
 */
const fitZoomOf = (size: L.Point, space: RadarSpace) =>
  Math.floor(Math.log2(Math.min(size.x / space.width, size.y / space.height)) / zoomSnap) *
  zoomSnap;

/** How far past the fitted view a Member can zoom in, in zoom levels (each doubles the scale). */
const zoomInLevels = 5;

export default function MapCanvas({
  radars,
  radarId: shownRadarId,
  onRadarChange,
  overlays,
  onPick,
  picking = false,
}: Omit<MapViewProps, "className">) {
  const [map, setMap] = useState<L.Map | null>(null);
  const [ownRadarId, setOwnRadarId] = useState<string>();
  const radar =
    radars.find((candidate) => candidate.id === (shownRadarId ?? ownRadarId)) ?? radars[0];
  const space = useRadarSpace(radar);

  const showRadar = (radarId: string) => {
    setOwnRadarId(radarId);
    onRadarChange?.(radarId);
  };

  const fit = useFitRadar(map, space);
  usePick(map, radar?.id, space, onPick);

  if (radar === undefined) {
    return (
      <p className="absolute inset-0 grid place-items-center text-sm text-neutral-400">
        This Map has no Radar yet.
      </p>
    );
  }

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
          "size-full bg-transparent! outline-none",
          picking && "[&.leaflet-grab]:cursor-crosshair",
        )}
      >
        {space !== undefined && (
          // Keyed, since react-leaflet only updates the image's URL, not its name.
          <ImageOverlay
            key={radar.id}
            url={radar.imageUrl}
            bounds={boundsOf(space)}
            alt={radar.name}
          />
        )}
        {space !== undefined && overlays !== undefined && (
          <RadarSpaceContext value={space}>{overlays(radar.id)}</RadarSpaceContext>
        )}
      </MapContainer>
      {radars.length > 1 && <RadarSwitch radars={radars} radar={radar} onChange={showRadar} />}
      <ZoomControls map={map} ready={space !== undefined} onFit={fit} />
    </div>
  );
}

/** Reports clicks on the Radar shown as points on it. Clicks beside the Radar are ignored. */
function usePick(
  map: L.Map | null,
  radarId: string | undefined,
  space: RadarSpace | undefined,
  onPick: MapViewProps["onPick"],
) {
  const onClick = useEffectEvent((event: L.LeafletMouseEvent) => {
    if (radarId === undefined || space === undefined || onPick === undefined) return;
    const point = radarPointOf(space, event.latlng);
    if (point !== undefined) onPick(radarId, point);
  });
  useEffect(() => {
    if (map === null) return;
    const pick = (event: L.LeafletMouseEvent) => onClick(event);
    map.on("click", pick);
    return () => {
      map.off("click", pick);
    };
  }, [map]);
}

/** Lays the Radar out once its image has loaded and its proportions are known. */
function useRadarSpace(radar: ViewedRadar | undefined): RadarSpace | undefined {
  const [loaded, setLoaded] = useState<{ url: string; space: RadarSpace }>();
  const url = radar?.imageUrl;
  useEffect(() => {
    if (url === undefined) return;
    const image = new Image();
    image.onload = () =>
      setLoaded({
        url,
        space: radarSpaceOf({
          width: image.naturalWidth,
          height: image.naturalHeight,
        }),
      });
    image.src = url;
    return () => {
      image.onload = null;
    };
  }, [url]);
  // Keep the last layout while the next Radar loads, so the view doesn't jump.
  return loaded?.space;
}

/**
 * Fits the Radar in view once the container has a size, and again whenever the
 * container resizes, until the Member zooms or pans away from the fitted view.
 * Returns a function that fits it again on request.
 */
function useFitRadar(map: L.Map | null, space: RadarSpace | undefined): () => void {
  const fittedShape = useRef<RadarSpace>(undefined);
  const fittedView = useRef<{ zoom: number; center: L.LatLng }>(undefined);

  const fit = useCallback(() => {
    if (map === null || space === undefined) return;
    const size = map.getSize();
    if (size.x === 0 || size.y === 0) return;
    // Centered at the zoom the limits are based on, rather than Leaflet's own rounding.
    map.setView(L.latLngBounds(boundsOf(space)).getCenter(), fitZoomOf(size, space), {
      animate: false,
    });
    fittedShape.current = space;
    fittedView.current = { zoom: map.getZoom(), center: map.getCenter() };
  }, [map, space]);

  useEffect(() => {
    if (map === null || space === undefined) return;
    const bounds = L.latLngBounds(boundsOf(space));
    const stillFitted = () => {
      const view = fittedView.current;
      return (
        view === undefined ||
        (map.getZoom() === view.zoom && map.getCenter().equals(view.center, 1e-6))
      );
    };
    // Zoom limits follow the container, which changes with the window and the sidebar.
    const layout = () => {
      const refit = stillFitted();
      // Leaflet answers `moveend` by panning back inside the max bounds, animated. Firing
      // it straight away would start that pan from the old view and carry on after the
      // refit below, pulling the Radar off-center; debounced, it sees the refitted view.
      map.invalidateSize({ pan: false, debounceMoveend: true });
      const size = map.getSize();
      if (size.x === 0 || size.y === 0) return;
      const fitZoom = fitZoomOf(size, space);
      map.setMinZoom(fitZoom - 1);
      map.setMaxZoom(fitZoom + zoomInLevels);
      if (refit) fit();
    };
    map.setMaxBounds(bounds.pad(0.5));
    const previous = fittedShape.current;
    if (
      previous !== undefined &&
      (previous.width !== space.width || previous.height !== space.height)
    ) {
      fittedView.current = undefined;
    }
    layout();
    const observer = new ResizeObserver(layout);
    observer.observe(map.getContainer());
    return () => observer.disconnect();
  }, [map, space, fit]);

  return fit;
}

const controlClass = "shadow-md";

function RadarSwitch({
  radars,
  radar,
  onChange,
}: {
  radars: ReadonlyArray<ViewedRadar>;
  radar: ViewedRadar;
  onChange: (radarId: string) => void;
}) {
  const index = radars.indexOf(radar);
  const above = radars[index - 1];
  const below = radars[index + 1];
  const items = radars.map((item) => ({ value: item.id, label: item.name }));
  return (
    <div className="absolute top-3 left-3 z-1000 flex items-center gap-1.5">
      <Button
        variant="secondary"
        size="icon-lg"
        className={controlClass}
        aria-label="Show the Radar above"
        disabled={above === undefined}
        onClick={() => above !== undefined && onChange(above.id)}
      >
        <ChevronUpIcon />
      </Button>
      <Select
        items={items}
        value={radar.id}
        onValueChange={(value) => {
          if (value !== null) onChange(value);
        }}
      >
        <SelectTrigger
          aria-label="Radar"
          className={cn(
            "h-8! min-w-28 border-transparent bg-secondary! text-secondary-foreground dark:bg-secondary!",
            controlClass,
          )}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {items.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Button
        variant="secondary"
        size="icon-lg"
        className={controlClass}
        aria-label="Show the Radar below"
        disabled={below === undefined}
        onClick={() => below !== undefined && onChange(below.id)}
      >
        <ChevronDownIcon />
      </Button>
    </div>
  );
}

function ZoomControls({
  map,
  ready,
  onFit,
}: {
  map: L.Map | null;
  ready: boolean;
  onFit: () => void;
}) {
  const [zoom, setZoom] = useState<{ now: number; min: number; max: number }>();
  useEffect(() => {
    if (map === null) return;
    const update = () =>
      setZoom({
        now: map.getZoom(),
        min: map.getMinZoom(),
        max: map.getMaxZoom(),
      });
    update();
    map.on("zoomend zoomlevelschange", update);
    return () => {
      map.off("zoomend zoomlevelschange", update);
    };
  }, [map, ready]);
  return (
    <div className="absolute top-3 right-3 z-1000 flex flex-col gap-1.5">
      <Button
        variant="secondary"
        size="icon-lg"
        className={controlClass}
        aria-label="Zoom in"
        disabled={!ready || (zoom !== undefined && zoom.now >= zoom.max)}
        onClick={() => map?.zoomIn()}
      >
        <PlusIcon />
      </Button>
      <Button
        variant="secondary"
        size="icon-lg"
        className={controlClass}
        aria-label="Zoom out"
        disabled={!ready || (zoom !== undefined && zoom.now <= zoom.min)}
        onClick={() => map?.zoomOut()}
      >
        <MinusIcon />
      </Button>
      <Button
        variant="secondary"
        size="icon-lg"
        className={controlClass}
        aria-label="Fit the Radar"
        disabled={!ready}
        onClick={onFit}
      >
        <ScanIcon />
      </Button>
    </div>
  );
}

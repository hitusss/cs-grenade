import type { MapViewProps, PointSelectHandler } from "./map-view";
import type { RadarSpace } from "./radar-space";
import type { RadarsUppermostFirst, ViewedRadar } from "./viewed-radar";

import { Array, Option } from "effect";
import L from "leaflet";
import {
  ChevronDownIcon,
  ChevronUpIcon,
  LoaderCircleIcon,
  MinusIcon,
  PlusIcon,
  ScanIcon,
} from "lucide-react";
import { Suspense, useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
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
import { boundsOf, radarPointOf } from "./radar-space";
import { RadarSpaceContext } from "./radar-space-context";
import { RadarImage, useRadarImage } from "./use-radar-image";
import { shownRadarOf } from "./viewed-radar";

import "leaflet/dist/leaflet.css";

const zoomSnap = 0.25;

// Leaflet's own `getBoundsZoom` clamps to the current zoom limits, which this result sets.
// https://github.com/Leaflet/Leaflet/blob/v1.9.4/src/map/Map.js
const fitZoomOf = (size: L.Point, space: RadarSpace) =>
  Math.floor(Math.log2(Math.min(size.x / space.width, size.y / space.height)) / zoomSnap) *
  zoomSnap;

const zoomInLevels = 5;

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
  usePick(map, { radar: selectedRadar, space, onPointSelect });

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
          // Keyed, since react-leaflet only updates the image's URL, not its name.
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

function usePick(
  map: L.Map | null,
  {
    radar,
    space,
    onPointSelect,
  }: {
    readonly radar: Option.Option<ViewedRadar>;
    readonly space: Option.Option<RadarSpace>;
    readonly onPointSelect: PointSelectHandler | undefined;
  },
) {
  const onClick = useEffectEvent((event: L.LeafletMouseEvent) => {
    if (Option.isNone(radar) || Option.isNone(space) || onPointSelect === undefined) {
      return;
    }

    const point = radarPointOf(space.value, event.latlng);
    if (Option.isSome(point)) {
      onPointSelect(radar.value.id, point.value);
    }
  });

  useEffect(() => {
    if (map === null) {
      return;
    }

    const pick = (event: L.LeafletMouseEvent) => onClick(event);
    map.on("click", pick);

    return () => {
      map.off("click", pick);
    };
  }, [map]);
}

function RadarImageStatus({
  name,
  image,
  onRetry,
}: {
  name: string;
  image: RadarImage;
  onRetry: () => void;
}) {
  return RadarImage.match(image, {
    Ready: () => null,
    Loading: () => (
      <p
        role="status"
        className="pointer-events-none absolute inset-0 z-1000 flex items-center justify-center gap-2 p-4 text-sm text-neutral-400"
      >
        <LoaderCircleIcon className="size-5 shrink-0 motion-safe:animate-spin" />
        <span className="min-w-0 wrap-anywhere">Loading {name}…</span>
      </p>
    ),
    Failed: () => (
      <div className="absolute inset-x-0 top-1/2 z-1000 flex -translate-y-1/2 flex-col items-center gap-3 p-4 text-center">
        <p role="alert" className="max-w-full text-sm wrap-anywhere text-neutral-200">
          Could not load {name} because its Radar image didn't load. Check your connection and try
          again.
        </p>
        <Button variant="secondary" size="sm" onClick={onRetry}>
          Try again
        </Button>
      </div>
    ),
  });
}

function useFitRadar(map: L.Map | null, shownSpace: Option.Option<RadarSpace>): () => void {
  const space = Option.getOrUndefined(shownSpace);
  const fittedShape = useRef<RadarSpace>(undefined);
  const fittedView = useRef<{ zoom: number; center: L.LatLng }>(undefined);

  const fit = useCallback(() => {
    if (map === null || space === undefined) {
      return;
    }

    const size = map.getSize();
    if (size.x === 0 || size.y === 0) {
      return;
    }

    map.setView(L.latLngBounds(boundsOf(space)).getCenter(), fitZoomOf(size, space), {
      animate: false,
    });
    fittedShape.current = space;
    fittedView.current = { zoom: map.getZoom(), center: map.getCenter() };
  }, [map, space]);

  useEffect(() => {
    if (map === null || space === undefined) {
      return;
    }

    const bounds = L.latLngBounds(boundsOf(space));

    const stillFitted = () => {
      const view = fittedView.current;

      return (
        view === undefined ||
        (map.getZoom() === view.zoom && map.getCenter().equals(view.center, 1e-6))
      );
    };

    const layout = () => {
      const refit = stillFitted();

      // Leaflet answers `moveend` by panning back inside the max bounds. Without the delay, that pan
      // starts from the old view and pulls the Radar off-center after the refit below.
      // https://github.com/Leaflet/Leaflet/blob/v1.9.4/src/map/Map.js
      map.invalidateSize({ pan: false, debounceMoveend: true });
      const size = map.getSize();
      if (size.x === 0 || size.y === 0) {
        return;
      }

      const fitZoom = fitZoomOf(size, space);
      map.setMinZoom(fitZoom - 1);
      map.setMaxZoom(fitZoom + zoomInLevels);
      if (refit) {
        fit();
      }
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
  radars: RadarsUppermostFirst;
  radar: ViewedRadar;
  onChange: (radarId: string) => void;
}) {
  const radarIndex = Array.findFirstIndex(radars, (item) => item === radar);
  const radarAbove = Option.flatMap(radarIndex, (index) => Array.get(radars, index - 1));
  const radarBelow = Option.flatMap(radarIndex, (index) => Array.get(radars, index + 1));
  const items = Array.map(radars, (item) => ({ value: item.id, label: item.name }));

  return (
    <div className="absolute top-3 left-3 z-1000 flex max-w-[calc(100%-4rem)] items-center gap-1.5">
      <Button
        variant="secondary"
        size="icon-lg"
        className={controlClass}
        aria-label="Show the Radar above"
        disabled={Option.isNone(radarAbove)}
        onClick={() => Option.isSome(radarAbove) && onChange(radarAbove.value.id)}
      >
        <ChevronUpIcon />
      </Button>
      <Select
        items={items}
        value={radar.id}
        onValueChange={(value) => {
          if (value !== null) {
            onChange(value);
          }
        }}
      >
        <SelectTrigger
          aria-label="Radar"
          className={cn(
            "h-8! w-36 min-w-0 border-transparent bg-secondary! text-secondary-foreground dark:bg-secondary!",
            controlClass,
          )}
        >
          <SelectValue className="min-w-0 truncate" title={radar.name} />
        </SelectTrigger>
        <SelectContent>
          {Array.map(items, (item) => (
            <SelectItem key={item.value} value={item.value} className="*:min-w-0 *:shrink!">
              <span className="wrap-anywhere whitespace-normal">{item.label}</span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Button
        variant="secondary"
        size="icon-lg"
        className={controlClass}
        aria-label="Show the Radar below"
        disabled={Option.isNone(radarBelow)}
        onClick={() => Option.isSome(radarBelow) && onChange(radarBelow.value.id)}
      >
        <ChevronDownIcon />
      </Button>
    </div>
  );
}

interface ZoomRange {
  readonly now: number;
  readonly min: number;
  readonly max: number;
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
  const [zoom, setZoom] = useState(Option.none<ZoomRange>());

  useEffect(() => {
    if (map === null) {
      return;
    }

    const update = () =>
      setZoom(
        Option.some({
          now: map.getZoom(),
          min: map.getMinZoom(),
          max: map.getMaxZoom(),
        }),
      );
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
        disabled={!ready || Option.exists(zoom, ({ now, max }) => now >= max)}
        onClick={() => map?.zoomIn()}
      >
        <PlusIcon />
      </Button>
      <Button
        variant="secondary"
        size="icon-lg"
        className={controlClass}
        aria-label="Zoom out"
        disabled={!ready || Option.exists(zoom, ({ now, min }) => now <= min)}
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

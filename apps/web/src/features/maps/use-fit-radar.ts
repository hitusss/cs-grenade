import type { RadarSpace } from "./radar-space";

import { Option } from "effect";
import L from "leaflet";
import { useCallback, useEffect, useRef } from "react";

import { boundsOf } from "./radar-space";

export const zoomSnap = 0.25;

// Leaflet's own `getBoundsZoom` clamps to the current zoom limits, which this result sets.
// https://github.com/Leaflet/Leaflet/blob/v1.9.4/src/map/Map.js
const fitZoomOf = (size: L.Point, space: RadarSpace) =>
  Math.floor(Math.log2(Math.min(size.x / space.width, size.y / space.height)) / zoomSnap) *
  zoomSnap;

const zoomInLevels = 5;

export function useFitRadar(map: L.Map | null, shownSpace: Option.Option<RadarSpace>): () => void {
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

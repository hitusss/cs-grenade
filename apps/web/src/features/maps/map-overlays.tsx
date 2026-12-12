import type { MapLineProps, MapMarkerProps } from "./map-marker";

import L from "leaflet";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useMap } from "react-leaflet";

import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { latLngOf, useRadarSpaceContext } from "./radar-space";

/**
 * A Leaflet marker whose content is React. Leaflet places an empty element at the
 * point; the content renders into it, centered on the point.
 */
export function MarkerOverlay({
  point,
  label,
  onSelect,
  popover,
  pressed,
  zIndexOffset = 0,
  className,
  children,
}: MapMarkerProps) {
  const map = useMap();
  const space = useRadarSpaceContext();
  const [container] = useState(() => document.createElement("div"));
  const marker = useRef<L.Marker>(undefined);
  const latLng = latLngOf(space, point);
  const interactive = onSelect !== undefined || popover !== undefined;
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const created = L.marker(L.latLng(0, 0), {
      icon: L.divIcon({ html: container, className: "", iconSize: undefined }),
      // The button inside takes the focus and the keys; Leaflet's own would be a second stop.
      keyboard: false,
      // Interactive, so a click on it isn't also a click on the Radar beneath.
      interactive,
    });
    marker.current = created;
    created.addTo(map);
    return () => {
      created.remove();
      marker.current = undefined;
    };
  }, [map, container, interactive]);

  const [lat, lng] = latLng;
  useEffect(() => {
    marker.current?.setLatLng([lat, lng]);
  }, [lat, lng, interactive]);

  useEffect(() => {
    marker.current?.setZIndexOffset(zIndexOffset);
  }, [zIndexOffset, interactive]);

  const centered = "absolute top-0 left-0 -translate-x-1/2 -translate-y-1/2";
  const buttonClassName = cn(
    centered,
    "grid cursor-pointer place-items-center rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring/60",
    className,
  );
  return createPortal(
    popover !== undefined ? (
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          aria-label={label}
          title={label}
          className={buttonClassName}
          // A click on it isn't also a click on the Radar beneath.
          onClick={(event) => event.stopPropagation()}
        >
          {children}
        </PopoverTrigger>
        <PopoverContent side="right" align="start" className="w-60 gap-1 p-1.5">
          {popover(() => setOpen(false))}
        </PopoverContent>
      </Popover>
    ) : onSelect !== undefined ? (
      <button
        type="button"
        aria-label={label}
        aria-pressed={pressed}
        title={label}
        className={buttonClassName}
        onClick={(event) => {
          event.stopPropagation();
          onSelect();
        }}
      >
        {children}
      </button>
    ) : (
      <div
        role="img"
        aria-label={label}
        title={label}
        className={cn(centered, "pointer-events-none grid place-items-center", className)}
      >
        {children}
      </div>
    ),
    container,
  );
}

/** A dashed line between two points, such as a Throw Position and its Landing Spot. */
export function LineOverlay({ from, to, className }: MapLineProps) {
  const map = useMap();
  const space = useRadarSpaceContext();
  const [fromLat, fromLng] = latLngOf(space, from);
  const [toLat, toLng] = latLngOf(space, to);

  useEffect(() => {
    const line = L.polyline(
      [
        [fromLat, fromLng],
        [toLat, toLng],
      ],
      {
        interactive: false,
        weight: 2,
        dashArray: "6 6",
        // Leaflet writes colors as SVG attributes, which can't use CSS variables, so the
        // color comes from a class instead.
        className: cn("stroke-primary", className),
      },
    );
    line.addTo(map);
    return () => {
      line.remove();
    };
  }, [map, fromLat, fromLng, toLat, toLng, className]);

  return null;
}

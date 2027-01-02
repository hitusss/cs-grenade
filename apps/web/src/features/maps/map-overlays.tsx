import type { MapLineProps, MapMarkerProps } from "./map-marker";

import L from "leaflet";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useMap } from "react-leaflet";

import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { latLngOf } from "./radar-space";
import { useRadarSpaceContext } from "./radar-space-context";

export function MarkerOverlay({
  point,
  label,
  onSelect,
  renderChoices,
  selected,
  stackingPriority = 0,
  className,
  children,
}: MapMarkerProps) {
  const map = useMap();
  const space = useRadarSpaceContext();
  const [container] = useState(() => document.createElement("div"));
  const marker = useRef<L.Marker>(undefined);
  const latLng = latLngOf(space, point);
  const interactive = onSelect !== undefined || renderChoices !== undefined;
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const created = L.marker(L.latLng(0, 0), {
      icon: L.divIcon({ html: container, className: "", iconSize: undefined }),
      // Leaflet makes the marker focusable by default, a second stop beside the button inside it.
      // https://github.com/Leaflet/Leaflet/blob/v1.9.4/src/layer/marker/Marker.js
      keyboard: false,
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
    marker.current?.setZIndexOffset(stackingPriority);
  }, [stackingPriority, interactive]);

  const centered = "absolute top-0 left-0 -translate-x-1/2 -translate-y-1/2";
  const buttonClassName = cn(
    centered,
    "grid cursor-pointer place-items-center rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring/60",
    className,
  );
  let content;
  if (renderChoices !== undefined) {
    content = (
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          aria-label={label}
          title={label}
          className={buttonClassName}
          onClick={(event) => event.stopPropagation()}
        >
          {children}
        </PopoverTrigger>
        <PopoverContent
          aria-label={label}
          className="max-h-(--available-height) w-60 gap-1 overflow-y-auto overscroll-contain p-1.5"
        >
          {renderChoices(() => setOpen(false))}
        </PopoverContent>
      </Popover>
    );
  } else if (onSelect !== undefined) {
    content = (
      <button
        type="button"
        aria-label={label}
        aria-pressed={selected}
        title={label}
        className={buttonClassName}
        onClick={(event) => {
          event.stopPropagation();
          onSelect();
        }}
      >
        {children}
      </button>
    );
  } else {
    content = (
      <div
        role="img"
        aria-label={label}
        title={label}
        className={cn(centered, "pointer-events-none grid place-items-center", className)}
      >
        {children}
      </div>
    );
  }

  return createPortal(content, container);
}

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

import type L from "leaflet";

import { Option } from "effect";
import { MinusIcon, PlusIcon, ScanIcon } from "lucide-react";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";

interface ZoomRange {
  readonly now: number;
  readonly min: number;
  readonly max: number;
}

export function ZoomControls({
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
        className="shadow-md"
        aria-label="Zoom in"
        disabled={!ready || Option.exists(zoom, ({ now, max }) => now >= max)}
        onClick={() => map?.zoomIn()}
      >
        <PlusIcon />
      </Button>
      <Button
        variant="secondary"
        size="icon-lg"
        className="shadow-md"
        aria-label="Zoom out"
        disabled={!ready || Option.exists(zoom, ({ now, min }) => now <= min)}
        onClick={() => map?.zoomOut()}
      >
        <MinusIcon />
      </Button>
      <Button
        variant="secondary"
        size="icon-lg"
        className="shadow-md"
        aria-label="Fit the Radar"
        disabled={!ready}
        onClick={onFit}
      >
        <ScanIcon />
      </Button>
    </div>
  );
}

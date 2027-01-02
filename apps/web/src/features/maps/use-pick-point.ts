import type L from "leaflet";
import type { PointSelectHandler } from "./map-view";
import type { RadarSpace } from "./radar-space";
import type { ViewedRadar } from "./viewed-radar";

import { Option } from "effect";
import { useEffect, useEffectEvent } from "react";

import { radarPointOf } from "./radar-space";

export function usePickPoint(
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

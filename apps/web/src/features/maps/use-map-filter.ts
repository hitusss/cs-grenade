import type { Map } from "@cs-grenade/sync";

import { Array } from "effect";
import { useMemo } from "react";

import { mapChoicesOf } from "./map-choices";

export function useMapFilter({
  rows,
  selectedMapId,
}: {
  readonly rows: ReadonlyArray<{ readonly map: Map }>;
  readonly selectedMapId: string;
}) {
  const maps = useMemo(() => mapChoicesOf(Array.map(rows, ({ map }) => map)), [rows]);
  const mapId = maps.has(selectedMapId) ? selectedMapId : "";

  return { maps, mapId };
}

import type { Map as GameMap } from "@cs-grenade/sync";

import { Array } from "effect";
import { useMemo } from "react";

import { mapChoices } from "./map-choices";

export function useMapFilter({
  rows,
  selectedMapId,
}: {
  readonly rows: ReadonlyArray<{ readonly map: GameMap }>;
  readonly selectedMapId: string;
}) {
  const maps = useMemo(() => mapChoices(Array.map(rows, ({ map }) => map)), [rows]);
  const mapId = maps.has(selectedMapId) ? selectedMapId : "";

  return { maps, mapId };
}

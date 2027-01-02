import type { Map } from "@cs-grenade/sync";

import { Array, Option } from "effect";
import { useMemo } from "react";

import { mapChoicesOf } from "./map-choices";

export function useMapFilter({
  rows,
  selectedMapId,
}: {
  readonly rows: ReadonlyArray<{ readonly map: Map }>;
  readonly selectedMapId: Option.Option<string>;
}) {
  const maps = useMemo(() => mapChoicesOf(Array.map(rows, ({ map }) => map)), [rows]);
  const mapId = Option.filter(selectedMapId, (id) => maps.has(id));

  return { maps, mapId };
}

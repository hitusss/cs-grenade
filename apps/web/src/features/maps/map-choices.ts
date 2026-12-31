import type { Map } from "@cs-grenade/sync";

import { Array } from "effect";

import { sortedByName } from "@/lib/names";

export const mapChoicesOf = (maps: globalThis.Iterable<Map>): ReadonlyMap<string, Map> =>
  new globalThis.Map(Array.map(sortedByName(maps), (map) => [map.id, map] as const));

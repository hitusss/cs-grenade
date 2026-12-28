import type { Map as GameMap } from "@cs-grenade/sync";

import { Array, Order, pipe } from "effect";

const byName = Order.mapInput(
  Order.make<string>((a, b) => Order.Number(a.localeCompare(b), 0)),
  (map: GameMap) => map.name,
);

export const mapChoices = (maps: globalThis.Iterable<GameMap>): ReadonlyMap<string, GameMap> =>
  new globalThis.Map(
    pipe(
      Array.fromIterable(maps),
      Array.sort(byName),
      Array.map((map) => [map.id, map] as const),
    ),
  );

import { useQuery } from "@rocicorp/zero/react";
import { Array, Option } from "effect";

import { queries } from "@cs-grenade/sync";

import { isConfirmed } from "@/features/sync/is-confirmed";

export function useGrenadeLineupCounts(enabled: boolean) {
  const [counts, details] = useQuery(enabled && queries.grenadeLineups.countsByThrowRadar());
  const hasCounts = isConfirmed(details);
  const [grenadeLineups, listDetails] = useQuery(
    enabled && !hasCounts && queries.grenadeLineups.list({}),
  );

  if (hasCounts && counts) {
    const countsByRadar = Option.some(
      new globalThis.Map(
        Array.map(counts, ({ throwRadarId, count }) => [throwRadarId, count] as const),
      ),
    );

    return { countsByRadar, details };
  } else {
    if (!grenadeLineups || !isConfirmed(listDetails)) {
      return { countsByRadar: Option.none(), details: listDetails };
    }

    const countsByRadar = Option.some(
      Array.reduce(
        grenadeLineups,
        new globalThis.Map<string, number>(),
        (byRadar, { throwRadarId }) =>
          byRadar.set(throwRadarId, (byRadar.get(throwRadarId) ?? 0) + 1),
      ),
    );

    return { countsByRadar, details: listDetails };
  }
}

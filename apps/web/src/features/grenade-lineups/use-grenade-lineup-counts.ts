import { useQuery } from "@rocicorp/zero/react";
import { Array, Option } from "effect";

import { queries } from "@cs-grenade/sync";

export function useGrenadeLineupCounts(enabled: boolean) {
  const [counts, details] = useQuery(enabled && queries.grenadeLineups.countsByThrowRadar());
  const hasCounts = details.type === "complete" || details.type === "cached";
  const [grenadeLineups, listDetails] = useQuery(
    enabled && !hasCounts && queries.grenadeLineups.list({}),
  );

  if (hasCounts && counts) {
    return Option.some(
      new globalThis.Map(
        Array.map(counts, ({ throwRadarId, count }) => [throwRadarId, count] as const),
      ),
    );
  } else {
    if (!grenadeLineups || (listDetails.type !== "cached" && listDetails.type !== "complete")) {
      return Option.none();
    }

    return Option.some(
      Array.reduce(
        grenadeLineups,
        new globalThis.Map<string, number>(),
        (byRadar, { throwRadarId }) =>
          byRadar.set(throwRadarId, (byRadar.get(throwRadarId) ?? 0) + 1),
      ),
    );
  }
}

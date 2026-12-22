import { useQuery } from "@rocicorp/zero/react";
import { Array, Option } from "effect";

import { queries } from "@cs-grenade/sync";

export function useGrenadeLineupCounts(enabled: boolean) {
  const [counts, details] = useQuery(enabled && queries.grenadeLineups.countsByThrowRadar());
  const hasCounts = details.type === "complete" || details.type === "cached";
  const [landingSpots, spotsDetails] = useQuery(
    enabled && !hasCounts && queries.grenadeLineups.landingSpots(),
  );

  if (hasCounts && counts) {
    return Option.some(
      new Map(Array.map(counts, ({ throwRadarId, count }) => [throwRadarId, count] as const)),
    );
  } else {
    if (!landingSpots || (spotsDetails.type !== "cached" && spotsDetails.type !== "complete")) {
      return Option.none();
    }

    return Option.some(
      Array.reduce(landingSpots, new Map<string, number>(), (byRadar, spot) =>
        byRadar.set(spot.radarId, (byRadar.get(spot.radarId) ?? 0) + spot.grenadeLineups.length),
      ),
    );
  }
}

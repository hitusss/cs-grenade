import type { GrenadeLineup, Map } from "@cs-grenade/sync";
import type { QueryResultDetails } from "@rocicorp/zero";

import { useQuery } from "@rocicorp/zero/react";
import { Array } from "effect";

import { can, canDeleteMap, queries } from "@cs-grenade/sync";

import { useAccess } from "@/features/access/access-provider";
import { isConfirmed } from "@/features/sync/is-confirmed";

export function useCanDeleteMap(
  map: Map,
  {
    landingSpots,
    landingSpotDetails,
  }: {
    readonly landingSpots: ReadonlyArray<{
      readonly grenadeLineups: ReadonlyArray<GrenadeLineup>;
    }>;
    readonly landingSpotDetails: QueryResultDetails;
  },
): boolean {
  const access = useAccess();
  const tacticsMayBlock = can(access, "tactic.read") && !can(access, "tactic.delete");
  const grenadeLineupsMayBlock =
    can(access, "grenadeLineup.read") && !can(access, "grenadeLineup.delete");
  const [tactics = [], tacticDetails] = useQuery(
    tacticsMayBlock && queries.tactics.ofMap({ mapId: map.id }),
  );
  const isContentKnown =
    (!tacticsMayBlock || isConfirmed(tacticDetails)) &&
    (!grenadeLineupsMayBlock || isConfirmed(landingSpotDetails));

  return (
    isContentKnown &&
    canDeleteMap(access, {
      map,
      grenadeLineups: Array.flatMap(landingSpots, ({ grenadeLineups }) => grenadeLineups),
      tactics,
    })
  );
}

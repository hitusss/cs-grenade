import type { Mention } from "@/components/markdown/mentions";
import type { LandingSpotWithGrenadeLineups } from "@/features/grenade-lineups/landing-spot-with-grenade-lineups";

import { Array } from "effect";

import { keepGrenadeLineups } from "@/features/grenade-lineups/grenade-lineup-filter";
import { grenadeLabels } from "@/features/grenades/labels";
import { sideLabels } from "@/features/sides/labels";
import { sortedByName } from "@/lib/names";

export const grenadeLineupMentionsOf = (
  landingSpots: ReadonlyArray<LandingSpotWithGrenadeLineups>,
): ReadonlyArray<Mention> =>
  Array.flatMap(sortedByName(landingSpots), (landingSpot) =>
    Array.map(sortedByName(landingSpot.grenadeLineups), ({ id, name, grenade, side }) => ({
      id,
      name,
      detail: `${landingSpot.name} · ${grenadeLabels[grenade]} · ${sideLabels[side]}`,
    })),
  );

export const linkedGrenadeLineupsOf = <T extends LandingSpotWithGrenadeLineups>(
  landingSpots: ReadonlyArray<T>,
  {
    mentionedIds,
    addedIds,
  }: { readonly mentionedIds: ReadonlyArray<string>; readonly addedIds: ReadonlyArray<string> },
) => {
  const linkedIds = new globalThis.Set([...mentionedIds, ...addedIds]);

  return { linkedIds, shown: keepGrenadeLineups(landingSpots, ({ id }) => linkedIds.has(id)) };
};

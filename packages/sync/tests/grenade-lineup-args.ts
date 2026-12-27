import type { LandingSpotChoice } from "@cs-grenade/contracts/grenade-lineups";

export const grenadeLineupArgs = (
  id: string,
  {
    landingSpot,
    videoMediaId,
    imageMediaIds = [],
  }: {
    readonly landingSpot: LandingSpotChoice;
    readonly videoMediaId: string;
    readonly imageMediaIds?: ReadonlyArray<string>;
  },
) => ({
  id,
  landingSpot,
  name: id,
  grenade: "smoke" as const,
  side: "t" as const,
  throwPosition: { radarId: "main", x: 0.1, y: 0.9 },
  mouseButton: "left" as const,
  jumpThrow: false,
  movement: "standing" as const,
  otherMovement: null,
  airTime: null,
  description: null,
  media: { videoMediaId, imageMediaIds },
});

import { LandingSpotChoice, LandingSpotId } from "@cs-grenade/contracts/grenade-lineups";

export interface GrenadeLineupMediaArgs {
  readonly imageMediaIds: ReadonlyArray<string>;
  readonly videoMediaId: string | null;
}

export const windowLandingSpot = LandingSpotChoice.cases.Existing.make({
  id: LandingSpotId.make("window"),
});

export const grenadeLineupArgs = (
  id: string,
  {
    landingSpot,
    throwRadarId,
    media,
  }: {
    readonly landingSpot: LandingSpotChoice;
    readonly throwRadarId: string;
    readonly media: GrenadeLineupMediaArgs;
  },
) => ({
  id,
  landingSpot,
  name: `Grenade Lineup ${id}`,
  grenade: "smoke" as const,
  side: "t" as const,
  throwPosition: { radarId: throwRadarId, x: 0.1, y: 0.9 },
  mouseButton: "left" as const,
  jumpThrow: true,
  movement: "standing" as const,
  otherMovement: null,
  airTime: 1.5,
  description: "**Aim** at the antenna.",
  media,
});

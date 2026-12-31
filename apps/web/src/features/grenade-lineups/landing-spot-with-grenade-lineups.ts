import type { GrenadeLineup, LandingSpot } from "@cs-grenade/sync";

export interface LandingSpotWithGrenadeLineups extends LandingSpot {
  readonly grenadeLineups: ReadonlyArray<GrenadeLineup>;
}

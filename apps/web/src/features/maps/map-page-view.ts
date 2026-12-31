import type { GrenadeLineup, LandingSpot } from "@cs-grenade/sync";

import { Schema } from "effect";

import { Grenade } from "@cs-grenade/contracts/grenades";
import { Side } from "@cs-grenade/contracts/sides";

import { ignoredWhenInvalid } from "@/lib/ignored-when-invalid";

export const MapPageView = Schema.Struct({
  radar: ignoredWhenInvalid(Schema.String),
  side: ignoredWhenInvalid(Side),
  grenade: ignoredWhenInvalid(Grenade),
  landingSpot: ignoredWhenInvalid(Schema.String),
  grenadeLineup: ignoredWhenInvalid(Schema.String),
});
export type MapPageView = typeof MapPageView.Type;

export const opensGrenadeLineup = (change: MapPageView): boolean =>
  change.grenadeLineup !== undefined;

export const grenadeLineupViewOf = (
  { id, side, grenade }: Pick<GrenadeLineup, "id" | "side" | "grenade">,
  landingSpot: Pick<LandingSpot, "id" | "radarId">,
): MapPageView => ({
  radar: landingSpot.radarId,
  landingSpot: landingSpot.id,
  grenadeLineup: id,
  side,
  grenade,
});

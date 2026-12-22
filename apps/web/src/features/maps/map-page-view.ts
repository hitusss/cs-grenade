import { Effect, Schema } from "effect";

import { Grenade } from "@cs-grenade/contracts/grenades";
import { Side } from "@cs-grenade/contracts/sides";

const ignoredWhenInvalid = <S extends Schema.Top>(schema: S) =>
  schema.pipe(
    Schema.catchDecoding(() => Effect.succeedNone),
    Schema.optional,
  );

export const MapPageView = Schema.Struct({
  radar: Schema.optional(Schema.String),
  side: ignoredWhenInvalid(Side),
  grenade: ignoredWhenInvalid(Grenade),
  landingSpot: Schema.optional(Schema.String),
  grenadeLineup: Schema.optional(Schema.String),
});
export type MapPageView = typeof MapPageView.Type;

export const opensGrenadeLineup = (change: MapPageView): boolean =>
  change.grenadeLineup !== undefined;

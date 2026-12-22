import { Array, Schema } from "effect";

import { Grenade } from "./grenades.ts";
import { RadarId, RadarPoint } from "./maps.ts";
import { MediaId } from "./media.ts";
import { Side } from "./sides.ts";

export const mouseButtons = ["left", "right", "both"] as const;
export const MouseButton = Schema.Literals(mouseButtons);
export type MouseButton = typeof MouseButton.Type;

export const movements = ["standing", "crouching", "walking", "running", "other"] as const;
export const Movement = Schema.Literals(movements);
export type Movement = typeof Movement.Type;

export const maxLandingSpotNameLength = 50;
export const maxOtherMovementLength = 50;
export const maxGrenadeLineupNameLength = 80;
export const maxGrenadeLineupDescriptionLength = 5000;
export const maxGrenadeLineupImages = 8;
export const maxAirTime = 30;

export const LandingSpotName = Schema.String.check(
  Schema.isTrimmed(),
  Schema.isBetweenLength(1, maxLandingSpotNameLength),
);

export const GrenadeLineupName = Schema.String.check(
  Schema.isTrimmed(),
  Schema.isBetweenLength(1, maxGrenadeLineupNameLength),
);

export const GrenadeLineupDescription = Schema.String.check(
  Schema.isTrimmed(),
  Schema.isBetweenLength(1, maxGrenadeLineupDescriptionLength),
);

export const OtherMovement = Schema.String.check(
  Schema.isTrimmed(),
  Schema.isBetweenLength(1, maxOtherMovementLength),
);

export const describesOtherMovement = Schema.makeFilter(
  (grenadeLineup: { readonly movement: Movement; readonly otherMovement: string | null }) =>
    (grenadeLineup.movement === "other") === (grenadeLineup.otherMovement !== null) ||
    (grenadeLineup.movement === "other"
      ? "Describe the movement."
      : "Only describe the movement when it's Other."),
);

export const AirTime = Schema.Finite.check(
  Schema.isGreaterThan(0),
  Schema.isLessThanOrEqualTo(maxAirTime),
);

export const GrenadeLineupId = Schema.NonEmptyString.pipe(Schema.brand("GrenadeLineupId"));
export type GrenadeLineupId = typeof GrenadeLineupId.Type;

export const LandingSpotId = Schema.String.pipe(
  Schema.check(Schema.isNonEmpty()),
  Schema.brand("LandingSpotId"),
);
export type LandingSpotId = typeof LandingSpotId.Type;

export const ThrowPosition = Schema.Struct({ radarId: RadarId, ...RadarPoint.fields });
export interface ThrowPosition extends Schema.Schema.Type<typeof ThrowPosition> {}

export const LandingSpotChoice = Schema.TaggedUnion({
  Existing: { id: LandingSpotId },
  New: {
    id: LandingSpotId,
    radarId: RadarId,
    name: LandingSpotName,
    ...RadarPoint.fields,
  },
});
export type LandingSpotChoice = typeof LandingSpotChoice.Type;

export const showsHowToThrow = (imageCount: number, hasVideo: boolean): true | string =>
  imageCount > 0 || hasVideo || "The Grenade Lineup has no image or video. Add at least one.";

export const GrenadeLineupMedia = Schema.Struct({
  imageMediaIds: Schema.Array(MediaId).check(Schema.isMaxLength(maxGrenadeLineupImages)),
  videoMediaId: Schema.NullOr(MediaId),
}).check(
  Schema.makeFilter((media) =>
    showsHowToThrow(media.imageMediaIds.length, media.videoMediaId !== null),
  ),
  Schema.makeFilter(
    (media) =>
      Array.dedupe(media.imageMediaIds).length === media.imageMediaIds.length ||
      "An image appears more than once. Remove the duplicate image.",
  ),
);

export interface GrenadeLineupMedia extends Schema.Schema.Type<typeof GrenadeLineupMedia> {}

export const GrenadeLineupDraft = Schema.Struct({
  landingSpot: LandingSpotChoice,
  name: GrenadeLineupName,
  grenade: Grenade,
  side: Side,
  throwPosition: ThrowPosition,
  mouseButton: MouseButton,
  jumpThrow: Schema.Boolean,
  movement: Movement,
  otherMovement: Schema.NullOr(OtherMovement),
  airTime: Schema.NullOr(AirTime),
  description: Schema.NullOr(GrenadeLineupDescription),
  media: GrenadeLineupMedia,
}).check(describesOtherMovement);
export interface GrenadeLineupDraft extends Schema.Schema.Type<typeof GrenadeLineupDraft> {}

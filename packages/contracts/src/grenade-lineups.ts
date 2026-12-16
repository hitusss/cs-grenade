import { Schema } from "effect";

import { RadarId, RadarPoint } from "./maps.ts";
import { MediaId } from "./media.ts";

export const grenades = ["smoke", "flash", "molotov", "he"] as const;
export const Grenade = Schema.Literals(grenades);
export type Grenade = typeof Grenade.Type;

export const sides = ["any", "ct", "t"] as const;
export const Side = Schema.Literals(sides);
export type Side = typeof Side.Type;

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
  (lineup: { readonly movement: Movement; readonly otherMovement: string | null }) =>
    (lineup.movement === "other") === (lineup.otherMovement !== null) ||
    (lineup.movement === "other"
      ? "Describe the movement."
      : "Only describe the movement when it's Other."),
);

export const AirTime = Schema.Finite.check(
  Schema.isGreaterThan(0),
  Schema.isLessThanOrEqualTo(maxAirTime),
);

export const GrenadeLineupId = Schema.NonEmptyString.pipe(Schema.brand("GrenadeLineupId"));
export type GrenadeLineupId = typeof GrenadeLineupId.Type;

export const LandingSpotId = Schema.String.check(Schema.isNonEmpty()).pipe(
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
  imageCount > 0 || hasVideo || "Add at least one image or a video.";

export const GrenadeLineupMedia = Schema.Struct({
  imageMediaIds: Schema.Array(MediaId).check(Schema.isMaxLength(maxGrenadeLineupImages)),
  videoMediaId: Schema.NullOr(MediaId),
}).check(
  Schema.makeFilter((media) =>
    showsHowToThrow(media.imageMediaIds.length, media.videoMediaId !== null),
  ),
  Schema.makeFilter(
    (media) =>
      new Set(media.imageMediaIds).size === media.imageMediaIds.length ||
      "Each image can be added once.",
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

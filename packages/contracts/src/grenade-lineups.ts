import { Array, Schema } from "effect";

import { ClientChosenId } from "./client-chosen-id.ts";
import { Grenade } from "./grenades.ts";
import { RadarId, RadarPoint } from "./maps.ts";
import { MediaId } from "./media.ts";
import { Side } from "./sides.ts";
import { trimmedText } from "./trimmed-text.ts";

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

export const LandingSpotName = trimmedText(maxLandingSpotNameLength);

export const GrenadeLineupName = trimmedText(maxGrenadeLineupNameLength);

export const GrenadeLineupDescription = trimmedText(maxGrenadeLineupDescriptionLength);

export const OtherMovement = trimmedText(maxOtherMovementLength);

export const missingOtherMovementMessage =
  "The movement description is missing. Describe the movement.";

export const extraOtherMovementMessage =
  "The movement has a description but isn't Other. Remove the description or choose Other.";

export const describesOtherMovement = Schema.makeFilter(
  (grenadeLineup: { readonly movement: Movement; readonly otherMovement: string | null }) =>
    (grenadeLineup.movement === "other") === (grenadeLineup.otherMovement !== null) ||
    (grenadeLineup.movement === "other" ? missingOtherMovementMessage : extraOtherMovementMessage),
);

export const AirTime = Schema.Finite.check(
  Schema.isGreaterThan(0),
  Schema.isLessThanOrEqualTo(maxAirTime),
);

export const GrenadeLineupId = ClientChosenId.pipe(Schema.brand("GrenadeLineupId"));
export type GrenadeLineupId = typeof GrenadeLineupId.Type;

export const LandingSpotId = ClientChosenId.pipe(Schema.brand("LandingSpotId"));
export type LandingSpotId = typeof LandingSpotId.Type;

export const ThrowPosition = Schema.Struct({ radarId: RadarId, ...RadarPoint.fields });
export type ThrowPosition = typeof ThrowPosition.Type;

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

export const showsHowToThrow = (images: ReadonlyArray<unknown>, hasVideo: boolean): true | string =>
  Array.isReadonlyArrayNonEmpty(images) ||
  hasVideo ||
  "The Grenade Lineup has no image or video. Add at least one.";

export const duplicateImagesMessage =
  "The Grenade Lineup contains duplicate images. Remove the duplicates and try again.";

export const GrenadeLineupMedia = Schema.Struct({
  imageMediaIds: Schema.Array(MediaId).check(Schema.isMaxLength(maxGrenadeLineupImages)),
  videoMediaId: Schema.NullOr(MediaId),
}).check(
  Schema.makeFilter((media) => showsHowToThrow(media.imageMediaIds, media.videoMediaId !== null)),
  Schema.makeFilter(
    (media) =>
      Array.dedupe(media.imageMediaIds).length === media.imageMediaIds.length ||
      duplicateImagesMessage,
  ),
);
export type GrenadeLineupMedia = typeof GrenadeLineupMedia.Type;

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
export type GrenadeLineupDraft = typeof GrenadeLineupDraft.Type;

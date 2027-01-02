import type { GrenadeLineup, GrenadeLineupImage, LandingSpot } from "@cs-grenade/sync";
import type { GrenadeLineupFilter } from "./grenade-lineup-filter";

import { Array, Option, Schema } from "effect";

import {
  AirTime,
  duplicateImagesMessage,
  GrenadeLineupDescription,
  GrenadeLineupName,
  LandingSpotName,
  maxAirTime,
  maxGrenadeLineupDescriptionLength,
  maxGrenadeLineupImages,
  maxGrenadeLineupNameLength,
  maxLandingSpotNameLength,
  maxOtherMovementLength,
  missingOtherMovementMessage,
  MouseButton,
  Movement,
  OtherMovement,
  showsHowToThrow,
  ThrowPosition,
} from "@cs-grenade/contracts/grenade-lineups";
import { Grenade } from "@cs-grenade/contracts/grenades";
import { Side } from "@cs-grenade/contracts/sides";

import { keyOf, MediaChoice } from "@/features/media/media-choice";
import { formatNumber } from "@/lib/format-number";
import { checkName, checkText } from "@/lib/text-check";
import { throwPositionOf } from "./throw-position";

const placement = {
  id: Schema.String,
  radarId: Schema.String,
  name: Schema.String,
  x: Schema.Finite,
  y: Schema.Finite,
};

export const LandingSpotField = Schema.TaggedUnion({ Existing: placement, New: placement });
export type LandingSpotField = typeof LandingSpotField.Type;

const checkLandingSpotName = checkName("Landing Spot", {
  schema: LandingSpotName,
  maxLength: maxLandingSpotNameLength,
});

const checkGrenadeLineupName = checkName("Grenade Lineup", {
  schema: GrenadeLineupName,
  maxLength: maxGrenadeLineupNameLength,
});

const checkDescription = checkText(GrenadeLineupDescription, {
  invalid: `The description is too long. Shorten it to ${formatNumber(maxGrenadeLineupDescriptionLength)} characters or fewer.`,
});

const checkOtherMovement = checkText(OtherMovement, {
  empty: missingOtherMovementMessage,
  invalid: `The movement description is too long. Shorten it to ${maxOtherMovementLength} characters or fewer.`,
});

export const otherMovementErrorMessage = (typed: string): string | undefined => {
  const checked = checkOtherMovement(typed);

  return checked === true ? undefined : checked;
};

const isAirTime = Schema.is(AirTime);

export const airTimeOf = (typed: string): Option.Option<number> => {
  const trimmed = typed.trim().replace(",", ".");

  return trimmed === "" ? Option.none() : Option.some(globalThis.Number(trimmed));
};

const validAirTime = (typed: string) => {
  const airTime = airTimeOf(typed);

  return Option.isNone(airTime) || isAirTime(airTime.value);
};

export const GrenadeLineupFields = Schema.Struct({
  landingSpot: Schema.Option(LandingSpotField),
  throwPosition: Schema.Option(ThrowPosition),
  name: Schema.String,
  grenade: Grenade,
  side: Side,
  mouseButton: MouseButton,
  jumpThrow: Schema.Boolean,
  movement: Movement,
  otherMovement: Schema.String,
  airTime: Schema.String,
  description: Schema.String,
  media: Schema.Struct({
    images: Schema.mutable(Schema.Array(MediaChoice)),
    video: Schema.Option(MediaChoice),
  }),
});
export type GrenadeLineupFields = typeof GrenadeLineupFields.Type;

const fields = GrenadeLineupFields.fields;

export const ValidGrenadeLineupFields = Schema.Struct({
  ...fields,
  landingSpot: fields.landingSpot.check(
    Schema.makeFilter(
      (landingSpot: Option.Option<LandingSpotField>) =>
        Option.isSome(landingSpot) || "The Landing Spot is missing. Place it on the Radar.",
    ),
    Schema.makeFilter(
      (landingSpot: Option.Option<LandingSpotField>) =>
        Option.isNone(landingSpot) || checkLandingSpotName(landingSpot.value.name),
    ),
  ),
  throwPosition: fields.throwPosition.check(
    Schema.makeFilter(
      (throwPosition: Option.Option<ThrowPosition>) =>
        Option.isSome(throwPosition) || "The Throw Position is missing. Place it on the Radar.",
    ),
  ),
  name: fields.name.check(Schema.makeFilter(checkGrenadeLineupName)),
  airTime: fields.airTime.check(
    Schema.makeFilter(
      (typed: string) =>
        validAirTime(typed) ||
        `Air Time must be greater than 0 and no more than ${maxAirTime} seconds. Enter a value such as 1.5.`,
    ),
  ),
  description: fields.description.check(Schema.makeFilter(checkDescription)),
  media: Schema.Struct({
    ...fields.media.fields,
    images: fields.media.fields.images.check(
      Schema.makeFilter(
        (images: ReadonlyArray<MediaChoice>) =>
          images.length <= maxGrenadeLineupImages ||
          `The Grenade Lineup exceeds the limit of ${maxGrenadeLineupImages} images. Remove the extra images.`,
      ),
      Schema.makeFilter(
        (images: ReadonlyArray<MediaChoice>) =>
          new globalThis.Set(Array.map(images, keyOf)).size === images.length ||
          duplicateImagesMessage,
      ),
    ),
  }).check(
    Schema.makeFilter(
      (media: {
        readonly images: ReadonlyArray<MediaChoice>;
        readonly video: Option.Option<MediaChoice>;
      }) => showsHowToThrow(media.images, Option.isSome(media.video)),
    ),
  ),
});

export const emptyGrenadeLineupFields = (filter: GrenadeLineupFilter): GrenadeLineupFields => ({
  landingSpot: Option.none(),
  throwPosition: Option.none(),
  name: "",
  grenade: filter.grenade,
  side: filter.side,
  mouseButton: "left",
  jumpThrow: false,
  movement: "standing",
  otherMovement: "",
  airTime: "",
  description: "",
  media: { images: [], video: Option.none() },
});

export interface GrenadeLineupEdit {
  readonly expectedVersion: number;
  readonly fields: GrenadeLineupFields;
}

export const grenadeLineupFieldsOf = (
  grenadeLineup: GrenadeLineup & {
    readonly landingSpot: LandingSpot | undefined;
    readonly images: ReadonlyArray<GrenadeLineupImage>;
  },
): GrenadeLineupFields => {
  const { landingSpot, videoMediaId } = grenadeLineup;

  return {
    landingSpot: Option.map(Option.fromNullishOr(landingSpot), ({ id, radarId, name, x, y }) =>
      LandingSpotField.cases.Existing.make({ id, radarId, name, x, y }),
    ),
    throwPosition: Option.some(throwPositionOf(grenadeLineup)),
    name: grenadeLineup.name,
    grenade: grenadeLineup.grenade,
    side: grenadeLineup.side,
    mouseButton: grenadeLineup.mouseButton,
    jumpThrow: grenadeLineup.jumpThrow,
    movement: grenadeLineup.movement,
    otherMovement: grenadeLineup.otherMovement ?? "",
    airTime: grenadeLineup.airTime === null ? "" : globalThis.String(grenadeLineup.airTime),
    description: grenadeLineup.description ?? "",
    media: {
      images: Array.map(grenadeLineup.images, (image) =>
        MediaChoice.cases.Stored.make({ mediaId: image.mediaId }),
      ),
      video: Option.map(Option.fromNullishOr(videoMediaId), (mediaId) =>
        MediaChoice.cases.Stored.make({ mediaId }),
      ),
    },
  };
};

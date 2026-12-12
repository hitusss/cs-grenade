import type { GrenadeLineup, GrenadeLineupImage, LandingSpot } from "@cs-grenade/sync";
import type { GrenadeLineupFilter } from "./grenade-lineup-filter";

import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import {
  AirTime,
  Grenade,
  GrenadeLineupDescription,
  GrenadeLineupName,
  LandingSpotName,
  maxAirTime,
  maxGrenadeLineupDescriptionLength,
  maxGrenadeLineupImages,
  maxGrenadeLineupNameLength,
  maxLandingSpotNameLength,
  maxOtherMovementLength,
  MouseButton,
  Movement,
  OtherMovement,
  showsHowToThrow,
  Side,
  ThrowPosition,
  type GrenadeLineupDraft,
} from "@cs-grenade/contracts/grenade-lineups";

import { MediaChoice, mediaIdOf } from "@/features/media/media-choice";
import { throwPositionOf } from "./throw-position";

/** A Landing Spot already on the Map, or one placed in the form. Both know where they are. */
export const LandingSpotField = Schema.Struct({
  _tag: Schema.Literals(["Existing", "New"]),
  id: Schema.String,
  radarId: Schema.String,
  name: Schema.String,
  x: Schema.Finite,
  y: Schema.Finite,
});
export type LandingSpotField = typeof LandingSpotField.Type;

/**
 * Text as typed is saved trimmed, so it's checked trimmed against the contract's
 * `schema`. Empty text gets `empty`, unless it's optional, and anything else `invalid`.
 */
const savesAs = (
  schema: Schema.Codec<string>,
  messages: { readonly empty?: string; readonly invalid: string },
) => {
  const isSaved = Schema.is(schema);
  return (typed: string): true | string => {
    const trimmed = typed.trim();
    if (trimmed === "") return messages.empty ?? true;
    return isSaved(trimmed) || messages.invalid;
  };
};

const checkLandingSpotName = savesAs(LandingSpotName, {
  empty: "Name the Landing Spot.",
  invalid: `Name the Landing Spot in at most ${maxLandingSpotNameLength} characters.`,
});

const checkName = savesAs(GrenadeLineupName, {
  empty: "Enter a name.",
  invalid: `Use at most ${maxGrenadeLineupNameLength} characters.`,
});

const checkDescription = savesAs(GrenadeLineupDescription, {
  invalid: `Keep the description under ${maxGrenadeLineupDescriptionLength} characters.`,
});

const checkOtherMovement = savesAs(OtherMovement, {
  empty: "Describe the movement.",
  invalid: `Use at most ${maxOtherMovementLength} characters.`,
});

/** Checks the movement typed in, which only counts with Other. */
export const describeOtherMovement = (typed: string): string | undefined => {
  const checked = checkOtherMovement(typed);
  return checked === true ? undefined : checked;
};

const isAirTime = Schema.is(AirTime);

/** The air time as typed, in seconds, such as `1.5` or `1,5`. Empty when it isn't known. */
export const airTimeOf = (typed: string): number | null | undefined => {
  const trimmed = typed.trim().replace(",", ".");
  if (trimmed === "") return null;
  const seconds = Number(trimmed);
  return isAirTime(seconds) ? seconds : undefined;
};

export const GrenadeLineupFields = Schema.Struct({
  landingSpot: Schema.NullOr(LandingSpotField).check(
    Schema.makeFilter(
      (landingSpot: LandingSpotField | null) =>
        landingSpot !== null || "Place the Landing Spot on the Radar.",
    ),
    Schema.makeFilter(
      (landingSpot: LandingSpotField | null) =>
        landingSpot === null || checkLandingSpotName(landingSpot.name),
    ),
  ),
  throwPosition: Schema.NullOr(ThrowPosition).check(
    Schema.makeFilter(
      (throwPosition: ThrowPosition | null) =>
        throwPosition !== null || "Place the Throw Position on the Radar.",
    ),
  ),
  name: Schema.String.check(Schema.makeFilter(checkName)),
  grenade: Grenade,
  side: Side,
  mouseButton: MouseButton,
  jumpThrow: Schema.Boolean,
  movement: Movement,
  /**
   * The movement in the Member's own words. Kept while another movement is chosen, but
   * only saved, and required, with Other: see `describeOtherMovement`.
   */
  otherMovement: Schema.String,
  airTime: Schema.String.check(
    Schema.makeFilter(
      (typed: string) =>
        airTimeOf(typed) !== undefined ||
        `Enter the seconds until it lands, such as 1.5, up to ${maxAirTime}.`,
    ),
  ),
  description: Schema.String.check(Schema.makeFilter(checkDescription)),
  media: Schema.Struct({
    images: Schema.mutable(Schema.Array(MediaChoice)).check(
      Schema.makeFilter(
        (images: ReadonlyArray<MediaChoice>) =>
          images.length <= maxGrenadeLineupImages ||
          `A Grenade Lineup has at most ${maxGrenadeLineupImages} images.`,
      ),
    ),
    video: Schema.NullOr(MediaChoice),
  }).check(
    Schema.makeFilter(
      (media: {
        readonly images: ReadonlyArray<MediaChoice>;
        readonly video: MediaChoice | null;
      }) => showsHowToThrow(media.images.length, media.video !== null),
    ),
  ),
});
export type GrenadeLineupFields = typeof GrenadeLineupFields.Type;

export const emptyGrenadeLineupFields = (filter: GrenadeLineupFilter): GrenadeLineupFields => ({
  landingSpot: null,
  throwPosition: null,
  name: "",
  grenade: filter.grenade,
  side: filter.side,
  mouseButton: "left",
  jumpThrow: false,
  movement: "standing",
  otherMovement: "",
  airTime: "",
  description: "",
  media: { images: [], video: null },
});

export const grenadeLineupFieldsOf = (
  grenadeLineup: GrenadeLineup & {
    readonly landingSpot: LandingSpot | undefined;
    readonly images: ReadonlyArray<GrenadeLineupImage>;
  },
): GrenadeLineupFields => {
  const { landingSpot, videoMediaId } = grenadeLineup;
  return {
    landingSpot:
      landingSpot === undefined
        ? null
        : {
            _tag: "Existing",
            id: landingSpot.id,
            radarId: landingSpot.radarId,
            name: landingSpot.name,
            x: landingSpot.x,
            y: landingSpot.y,
          },
    throwPosition: throwPositionOf(grenadeLineup),
    name: grenadeLineup.name,
    grenade: grenadeLineup.grenade,
    side: grenadeLineup.side,
    mouseButton: grenadeLineup.mouseButton,
    jumpThrow: grenadeLineup.jumpThrow,
    movement: grenadeLineup.movement,
    otherMovement: grenadeLineup.otherMovement ?? "",
    airTime: grenadeLineup.airTime === null ? "" : String(grenadeLineup.airTime),
    description: grenadeLineup.description ?? "",
    media: {
      images: grenadeLineup.images.map((image) => ({ _tag: "Stored", mediaId: image.mediaId })),
      video: videoMediaId === null ? null : { _tag: "Stored", mediaId: videoMediaId },
    },
  };
};

/** The form was saved without a field its validation requires. */
const incomplete = (what: string) => Effect.die(new Error(`The form was saved without ${what}`));

/** Uploads the images and video picked in the form, giving the Grenade Lineup as the mutators take it. */
export const uploadGrenadeLineupMedia = Effect.fn("uploadGrenadeLineupMedia")(function* (
  fields: GrenadeLineupFields,
) {
  const { landingSpot, throwPosition } = fields;
  const airTime = airTimeOf(fields.airTime);
  if (landingSpot === null) return yield* incomplete("a Landing Spot");
  if (throwPosition === null) return yield* incomplete("a Throw Position");
  if (airTime === undefined) return yield* incomplete("a valid air time");
  const otherMovement = fields.movement === "other" ? fields.otherMovement.trim() : null;
  if (otherMovement !== null && describeOtherMovement(otherMovement) !== undefined) {
    return yield* incomplete("a valid description of the movement");
  }
  const [imageMediaIds, videoMediaId] = yield* Effect.all(
    [
      Effect.forEach(fields.media.images, (image) => mediaIdOf(image, "grenadeLineupImage"), {
        concurrency: 2,
      }),
      fields.media.video === null
        ? Effect.succeed(null)
        : mediaIdOf(fields.media.video, "grenadeLineupVideo"),
    ],
    { concurrency: 2 },
  );
  const description = fields.description.trim();
  const saved: GrenadeLineupDraft = {
    landingSpot:
      landingSpot._tag === "Existing"
        ? { _tag: "Existing", id: landingSpot.id }
        : {
            _tag: "New",
            id: landingSpot.id,
            radarId: landingSpot.radarId,
            name: landingSpot.name.trim(),
            x: landingSpot.x,
            y: landingSpot.y,
          },
    name: fields.name.trim(),
    grenade: fields.grenade,
    side: fields.side,
    throwPosition,
    mouseButton: fields.mouseButton,
    jumpThrow: fields.jumpThrow,
    movement: fields.movement,
    otherMovement,
    airTime,
    description: description === "" ? null : description,
    media: { imageMediaIds, videoMediaId },
  };
  return saved;
});

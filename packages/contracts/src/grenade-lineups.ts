import * as Schema from "effect/Schema";

import { RadarPoint } from "./maps.ts";
import { MediaId } from "./media.ts";

/**
 * The Grenades a Grenade Lineup can throw, in the order they're offered. The CT's
 * Incendiary counts as a `molotov`.
 */
export const grenades = ["smoke", "flash", "molotov", "he"] as const;
export const Grenade = Schema.Literals(grenades);
export type Grenade = typeof Grenade.Type;

/** The Side a Grenade Lineup is for. `any` works for both T and CT. */
export const sides = ["any", "ct", "t"] as const;
export const Side = Schema.Literals(sides);
export type Side = typeof Side.Type;

/** Left throws far, right lobs short, both together land in between. */
export const mouseButtons = ["left", "right", "both"] as const;
export const MouseButton = Schema.Literals(mouseButtons);
export type MouseButton = typeof MouseButton.Type;

/** How the player moves while throwing. `other` is described in the player's own words. */
export const movements = ["standing", "crouching", "walking", "running", "other"] as const;
export const Movement = Schema.Literals(movements);
export type Movement = typeof Movement.Type;

export const maxLandingSpotNameLength = 50;
export const maxOtherMovementLength = 50;
export const maxGrenadeLineupNameLength = 80;
export const maxGrenadeLineupDescriptionLength = 5000;
export const maxGrenadeLineupImages = 8;
/** Air time in seconds. CS2's longest throws stay in the air for a few seconds. */
export const maxAirTime = 30;

export const LandingSpotName = Schema.String.check(
  Schema.isTrimmed(),
  Schema.isBetweenLength(1, maxLandingSpotNameLength),
);

export const GrenadeLineupName = Schema.String.check(
  Schema.isTrimmed(),
  Schema.isBetweenLength(1, maxGrenadeLineupNameLength),
);

/** Markdown, written in the description editor. */
export const GrenadeLineupDescription = Schema.String.check(
  Schema.isTrimmed(),
  Schema.isBetweenLength(1, maxGrenadeLineupDescriptionLength),
);

/** A movement the options don't cover, such as "Crouch-jumping" or "Running left". */
export const OtherMovement = Schema.String.check(
  Schema.isTrimmed(),
  Schema.isBetweenLength(1, maxOtherMovementLength),
);

/** Describing the movement goes with `other`, and only with it. */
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

const Id = Schema.String.check(Schema.isNonEmpty());

/** Where the player stands to throw: on any Radar of the Landing Spot's Map, such as a floor above it. */
export const ThrowPosition = Schema.Struct({ radarId: Id, ...RadarPoint.fields });
export type ThrowPosition = typeof ThrowPosition.Type;

/** The Landing Spot a Grenade Lineup lands on: one already on the Map, or a new one. */
export const LandingSpotChoice = Schema.Union([
  Schema.TaggedStruct("Existing", { id: Id }),
  Schema.TaggedStruct("New", {
    id: Id,
    radarId: Id,
    name: LandingSpotName,
    ...RadarPoint.fields,
  }),
]);
export type LandingSpotChoice = typeof LandingSpotChoice.Type;

/**
 * A Grenade Lineup shows how to throw, so it needs at least one image or a video. Gives
 * the problem when it has neither, for a Schema filter.
 */
export const showsHowToThrow = (imageCount: number, hasVideo: boolean): true | string =>
  imageCount > 0 || hasVideo || "Add at least one image or a video.";

/** Images, in the order they're shown, and an optional video: see `showsHowToThrow`. */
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

/** A Grenade Lineup as it's saved, apart from its id. */
export const GrenadeLineupDraft = Schema.Struct({
  landingSpot: LandingSpotChoice,
  name: GrenadeLineupName,
  grenade: Grenade,
  side: Side,
  throwPosition: ThrowPosition,
  mouseButton: MouseButton,
  jumpThrow: Schema.Boolean,
  movement: Movement,
  /** The movement in the player's own words, with `other` only. */
  otherMovement: Schema.NullOr(OtherMovement),
  airTime: Schema.NullOr(AirTime),
  description: Schema.NullOr(GrenadeLineupDescription),
  media: GrenadeLineupMedia,
}).check(describesOtherMovement);
export type GrenadeLineupDraft = typeof GrenadeLineupDraft.Type;

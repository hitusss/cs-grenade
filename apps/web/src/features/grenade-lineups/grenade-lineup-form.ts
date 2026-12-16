import type { GrenadeLineup, GrenadeLineupImage, LandingSpot } from "@cs-grenade/sync";
import type { GrenadeLineupFilter } from "./grenade-lineup-filter";
import type { Mutation } from "@/features/sync/mutation";

import { Effect, Schema } from "effect";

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
  GrenadeLineupDraft,
  describesOtherMovement,
} from "@cs-grenade/contracts/grenade-lineups";

import { keyOf, MediaChoice, mediaIdOf } from "@/features/media/media-choice";
import { throwPositionOf } from "./throw-position";

export const LandingSpotField = Schema.Struct({
  _tag: Schema.Literals(["Existing", "New"]),
  id: Schema.String,
  radarId: Schema.String,
  name: Schema.String,
  x: Schema.Finite,
  y: Schema.Finite,
});
export type LandingSpotField = typeof LandingSpotField.Type;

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

export const describeOtherMovement = (typed: string): string | undefined => {
  const checked = checkOtherMovement(typed);
  return checked === true ? undefined : checked;
};

const isAirTime = Schema.is(AirTime);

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
      Schema.makeFilter(
        (images: ReadonlyArray<MediaChoice>) =>
          new Set(images.map(keyOf)).size === images.length || "Each image can be added once.",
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

const PendingGrenadeLineup = Schema.Struct({
  ...GrenadeLineupDraft.fields,
  media: GrenadeLineupFields.fields.media,
}).check(describesOtherMovement);

export const saveGrenadeLineup = Effect.fn("GrenadeLineups.save")(function* (
  fields: GrenadeLineupFields,
  submit: (draft: GrenadeLineupDraft) => Mutation,
) {
  const { landingSpot } = fields;
  const draft = yield* Schema.decodeUnknownEffect(Schema.toType(PendingGrenadeLineup))({
    ...fields,
    landingSpot:
      landingSpot?._tag === "New" ? { ...landingSpot, name: landingSpot.name.trim() } : landingSpot,
    name: fields.name.trim(),
    airTime: airTimeOf(fields.airTime),
    otherMovement: fields.movement === "other" ? fields.otherMovement.trim() : null,
    description: fields.description.trim() || null,
  });
  const [imageMediaIds, videoMediaId] = yield* Effect.all(
    [
      Effect.forEach(draft.media.images, (image) => mediaIdOf(image, "grenadeLineupImage"), {
        concurrency: 2,
      }),
      draft.media.video === null
        ? Effect.succeed(null)
        : mediaIdOf(draft.media.video, "grenadeLineupVideo"),
    ],
    { concurrency: 2 },
  );
  const saved = yield* Schema.decodeEffect(GrenadeLineupDraft)({
    ...draft,
    media: { imageMediaIds, videoMediaId },
  });
  yield* submit(saved);
});

import type { GrenadeLineupFields } from "./grenade-lineup-form";
import type { Mutation } from "@/features/sync/mutation";

import { Effect, Option, Schema } from "effect";

import { describesOtherMovement, GrenadeLineupDraft } from "@cs-grenade/contracts/grenade-lineups";

import { mediaIdOf } from "@/features/media/upload-media";
import { airTimeOf, LandingSpotField, ValidGrenadeLineupFields } from "./grenade-lineup-form";

const PendingGrenadeLineup = Schema.Struct({
  ...GrenadeLineupDraft.fields,
  media: ValidGrenadeLineupFields.fields.media,
}).check(describesOtherMovement);

export const saveGrenadeLineup = Effect.fn("GrenadeLineups.save")(function* (
  fields: GrenadeLineupFields,
  submit: (draft: GrenadeLineupDraft) => Mutation,
) {
  const landingSpot = Option.map(fields.landingSpot, (placement) =>
    LandingSpotField.guards.New(placement)
      ? LandingSpotField.cases.New.make({ ...placement, name: placement.name.trim() })
      : placement,
  );
  const draft = yield* Schema.decodeUnknownEffect(Schema.toType(PendingGrenadeLineup))({
    ...fields,
    landingSpot: Option.getOrUndefined(landingSpot),
    throwPosition: Option.getOrUndefined(fields.throwPosition),
    name: fields.name.trim(),
    airTime: Option.getOrNull(airTimeOf(fields.airTime)),
    otherMovement: fields.movement === "other" ? fields.otherMovement.trim() : null,
    description: fields.description.trim() || null,
  });

  const [imageMediaIds, video] = yield* Effect.all(
    [
      Effect.forEach(draft.media.images, (image) => mediaIdOf(image, "grenadeLineupImage"), {
        concurrency: 2,
      }),
      Option.isNone(draft.media.video)
        ? Effect.succeedNone
        : Effect.asSome(mediaIdOf(draft.media.video.value, "grenadeLineupVideo")),
    ],
    { concurrency: 2 },
  );

  const saved = yield* Schema.decodeEffect(GrenadeLineupDraft)({
    ...draft,
    media: { imageMediaIds, videoMediaId: Option.getOrNull(video) },
  });
  yield* submit(saved);
});

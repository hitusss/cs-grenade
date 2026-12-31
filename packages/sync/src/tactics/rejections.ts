import { Schema } from "effect";

export const TacticGrenadeLineupConflict = Schema.TaggedUnion({
  Repeated: { grenadeLineupId: Schema.String },
  UnavailableOnMap: { grenadeLineupId: Schema.String },
});
export type TacticGrenadeLineupConflict = typeof TacticGrenadeLineupConflict.Type;

export const tacticRejections = {
  DrawingOutsideMap: {
    mapId: Schema.String,
    tacticId: Schema.String,
    radarId: Schema.optionalKey(Schema.String),
  },
  InvalidTacticGrenadeLineups: {
    mapId: Schema.String,
    tacticId: Schema.String,
    conflict: Schema.optionalKey(TacticGrenadeLineupConflict),
  },
  CannotCreateTactic: { tacticId: Schema.String },
  DuplicateTactic: { tacticId: Schema.String },
  CannotEditTactic: { tacticId: Schema.String },
  MissingTactic: { tacticId: Schema.String, mapId: Schema.String },
  StaleTactic: { tacticId: Schema.String },
  CannotDeleteTactic: { tacticId: Schema.String },
};

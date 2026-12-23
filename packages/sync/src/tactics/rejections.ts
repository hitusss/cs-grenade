import { Schema } from "effect";

export const TacticLineupConflict = Schema.TaggedUnion({
  Repeated: { grenadeLineupId: Schema.String },
  UnavailableOnMap: { grenadeLineupId: Schema.String },
});
export type TacticLineupConflict = typeof TacticLineupConflict.Type;

export const tacticRejections = {
  DrawingOutsideMap: {
    mapId: Schema.String,
    tacticId: Schema.String,
    radarId: Schema.optionalKey(Schema.String),
  },
  InvalidTacticLineups: {
    mapId: Schema.String,
    tacticId: Schema.String,
    conflict: Schema.optionalKey(TacticLineupConflict),
  },
  CannotCreateTactic: { tacticId: Schema.String },
  DuplicateTactic: { tacticId: Schema.String },
  CannotEditTactic: { tacticId: Schema.String },
  MissingTactic: { tacticId: Schema.String, mapId: Schema.String },
  StaleTactic: { tacticId: Schema.String },
  CannotDeleteTactic: { tacticId: Schema.String },
};

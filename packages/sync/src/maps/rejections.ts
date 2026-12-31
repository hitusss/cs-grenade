import { Schema } from "effect";

export const RadarUse = Schema.TaggedUnion({
  LandingSpot: {},
  ThrowPosition: {},
  Drawing: {},
});
export type RadarUse = typeof RadarUse.Type;

export const mapRejections = {
  MissingMap: { mapId: Schema.String },
  MapNameTaken: { mapId: Schema.String, name: Schema.String },
  DuplicateRadarIds: { mapId: Schema.String },
  DuplicateRadarNames: { mapId: Schema.String },
  RadarOnAnotherMap: { mapId: Schema.String },
  RadarInUse: {
    mapId: Schema.optionalKey(Schema.String),
    radarId: Schema.String,
    name: Schema.String,
    use: Schema.optionalKey(RadarUse),
  },
  CannotCreateMap: { mapId: Schema.String },
  DuplicateMap: { mapId: Schema.String },
  CannotEditMap: { mapId: Schema.String },
  StaleMap: { mapId: Schema.String },
  CannotDeleteMap: { mapId: Schema.String },
  ServerTransactionRequired: { mapId: Schema.String },
  MapHasProtectedContent: { mapId: Schema.String, name: Schema.String },
  MapHasProtectedGrenadeLineups: { mapId: Schema.String, name: Schema.String },
  MapHasProtectedTactics: { mapId: Schema.String, name: Schema.String },
};

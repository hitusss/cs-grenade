import { Schema } from "effect";

export const grenadeLineupRejections = {
  MissingLandingSpot: { landingSpotId: Schema.String },
  DuplicateLandingSpot: { landingSpotId: Schema.String },
  MissingRadar: { radarId: Schema.String },
  MissingThrowRadar: { throwRadarId: Schema.String },
  ThrowOnAnotherMap: { landingSpotId: Schema.String, throwRadarId: Schema.String },
  GrenadeLineupOnAnotherMap: { grenadeLineupId: Schema.String },
  CannotCreateGrenadeLineup: { grenadeLineupId: Schema.String },
  DuplicateGrenadeLineup: { grenadeLineupId: Schema.String },
  MissingGrenadeLineup: { grenadeLineupId: Schema.String },
  StaleGrenadeLineup: { grenadeLineupId: Schema.String },
  CannotEditGrenadeLineup: { grenadeLineupId: Schema.String },
  CannotDeleteGrenadeLineup: { grenadeLineupId: Schema.String },
};

import { Schema } from "effect";

export const CreatorId = Schema.OptionFromNullOr(Schema.NonEmptyString);

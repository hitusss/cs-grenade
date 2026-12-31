import { Schema } from "effect";

export const trimmedText = (maxLength: number) =>
  Schema.String.check(Schema.isTrimmed(), Schema.isBetweenLength(1, maxLength));

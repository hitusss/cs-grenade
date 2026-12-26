import { Schema } from "effect";

const maxClientChosenIdLength = 64;

export const ClientChosenId = Schema.String.check(
  Schema.isBetweenLength(1, maxClientChosenIdLength),
);

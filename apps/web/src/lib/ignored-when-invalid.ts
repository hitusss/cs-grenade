import { Effect, Schema } from "effect";

export const ignoredWhenInvalid = <S extends Schema.Top>(schema: S) =>
  schema.pipe(
    Schema.catchDecoding(() => Effect.succeedNone),
    Schema.optional,
  );

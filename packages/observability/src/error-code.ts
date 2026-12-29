import { Array, Option, pipe, Schema } from "effect";

export const errorCodeField = "error.code";

const maxCauses = 8;

const postgresOrSystemCode = /^(?:[0-9A-Z]{5}|E[A-Z_]{3,30})$/;

const CodedError = Schema.Struct({
  code: Schema.String.check(Schema.isPattern(postgresOrSystemCode)),
});

const decodeCode = Schema.decodeUnknownOption(CodedError);
const decodeCause = Schema.decodeUnknownOption(Schema.Struct({ cause: Schema.Unknown }));

const causeOf = (error: unknown) => Option.map(decodeCause(error), ({ cause }) => cause);

const causesOf = (error: unknown) =>
  Array.unfold({ next: Option.some(error), depth: 0 }, ({ next, depth }) =>
    depth < maxCauses
      ? Option.map(next, (cause) => [cause, { next: causeOf(cause), depth: depth + 1 }] as const)
      : Option.none(),
  );

export const errorCodeOf = (error: unknown): Option.Option<string> =>
  pipe(
    causesOf(error),
    Array.map((cause) => decodeCode(cause)),
    Array.getSomes,
    Array.head,
    Option.map(({ code }) => code),
  );

export const errorCodeAttributesOf = (error: unknown): globalThis.Record<string, string> =>
  Option.match(errorCodeOf(error), {
    onNone: () => ({}),
    onSome: (code) => ({ [errorCodeField]: code }),
  });

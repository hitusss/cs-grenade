import { Array, Option, pipe, Record, Schema } from "effect";

export const errorCodeField = "error.code";

const maxCauses = 8;

const postgresOrSystemCode = /^(?:[0-9A-Z]{5}|E[A-Z_]{3,30})$/;

const CodedError = Schema.Struct({
  code: Schema.String.check(Schema.isPattern(postgresOrSystemCode)),
});

const decodeCode = Schema.decodeUnknownOption(CodedError);
const decodeMessage = Schema.decodeUnknownOption(Schema.Struct({ message: Schema.String }));
const decodeCause = Schema.decodeUnknownOption(Schema.Struct({ cause: Schema.Unknown }));

// pg and Workers' sockets describe these failures only in words:
// pg-pool/index.js and pg/lib/client.js
// https://github.com/cloudflare/workerd/blob/v1.20261117.1/src/workerd/api/sockets.c++
// https://github.com/cloudflare/workerd/blob/v1.20261117.1/src/workerd/jsg/util.c++
const connectionFailureCodes: globalThis.Record<string, string> = {
  "Connection terminated due to connection timeout": "ETIMEDOUT",
  "timeout exceeded when trying to connect": "ETIMEDOUT",
  "Connection terminated unexpectedly": "ECONNRESET",
  "Network connection lost.": "ECONNRESET",
  // Cloudflare's wording: https://github.com/cloudflare/workerd/blob/v1.20261117.1/src/workerd/api/sockets.c++
  // oxlint-disable-next-line cs-grenade/copy-style
  "proxy request failed, cannot connect to the specified address": "ECONNREFUSED",
};

const connectionFailureCodeOf = (error: unknown) =>
  Option.flatMap(decodeMessage(error), ({ message }) =>
    Record.get(connectionFailureCodes, message),
  );

const codeOf = (error: unknown) =>
  pipe(
    decodeCode(error),
    Option.map(({ code }) => code),
    Option.orElse(() => connectionFailureCodeOf(error)),
  );

const causeOf = (error: unknown) => Option.map(decodeCause(error), ({ cause }) => cause);

const causesOf = (error: unknown) =>
  Array.unfold({ next: Option.some(error), depth: 0 }, ({ next, depth }) =>
    depth < maxCauses
      ? Option.map(next, (cause) => [cause, { next: causeOf(cause), depth: depth + 1 }] as const)
      : Option.none(),
  );

export const errorCodeOf = (error: unknown): Option.Option<string> =>
  Array.findFirst(causesOf(error), codeOf);

export const errorCodeAttributesOf = (error: unknown): globalThis.Record<string, string> =>
  Option.match(errorCodeOf(error), {
    onNone: () => ({}),
    onSome: (code) => ({ [errorCodeField]: code }),
  });

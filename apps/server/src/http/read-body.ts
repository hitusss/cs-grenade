import type { HttpServerRequest } from "effect/http";

import { Data, Effect, Option, pipe, Schema, Stream } from "effect";

export class BodyTooLarge extends Data.TaggedError("BodyTooLarge")<{
  readonly maxBytes: number;
}> {}

const decodeByteCount = Schema.decodeUnknownOption(
  Schema.NumberFromString.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(0)),
);

const declaredSizeOf = (request: HttpServerRequest.HttpServerRequest) =>
  pipe(Option.fromNullishOr(request.headers["content-length"]), Option.flatMap(decodeByteCount));

export const readBody = Effect.fnUntraced(function* (
  request: HttpServerRequest.HttpServerRequest,
  { maxBytes }: { readonly maxBytes: number },
) {
  const size = Option.getOrElse(declaredSizeOf(request), () => maxBytes);
  if (size > maxBytes) {
    return yield* new BodyTooLarge({ maxBytes });
  }

  const buffer = new Uint8Array(size);
  let length = 0;
  yield* Stream.runForEach(request.stream, (chunk) => {
    if (length + chunk.byteLength > size) {
      return Effect.fail(new BodyTooLarge({ maxBytes }));
    }

    buffer.set(chunk, length);
    length += chunk.byteLength;

    return Effect.void;
  });

  return buffer.subarray(0, length);
});

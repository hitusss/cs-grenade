import { Clock, Effect, Option, pipe, String } from "effect";

const header = "server-timing";

const handlerDuration = /^handler;dur=(\d+)$/;

export const reportHandlingTime = <E, R>(handle: Effect.Effect<Response, E, R>) =>
  Effect.gen(function* () {
    const startedAt = yield* Clock.currentTimeMillis;
    const response = yield* handle;
    const answeredAt = yield* Clock.currentTimeMillis;

    const timed = new Response(response.body, response);
    timed.headers.set(header, `handler;dur=${answeredAt - startedAt}`);

    return timed;
  });

export const handlingTimeOf = ({ headers }: Response) =>
  pipe(
    Option.fromNullishOr(headers.get(header)),
    Option.flatMap(String.match(handlerDuration)),
    Option.map(([, millis]) => globalThis.Number(millis)),
  );

import { assert, it } from "@effect/vitest";
import { Effect, Fiber, Logger, References } from "effect";
import { TestClock } from "effect/testing";

import { reportHandlingTime } from "@cs-grenade/observability";

import { forwardToServer } from "@/lib/forward-to-server";
import { web } from "@/telemetry-names";

const request = new globalThis.Request("https://web.test/api/setup", {
  headers: { tracestate: "public", "x-b3-traceid": "public" },
});

const forwardThrough = Effect.fn("web.fetch")(function* (
  fetch: (request: globalThis.Request) => Promise<Response>,
) {
  const span = yield* Effect.currentSpan;
  const response = yield* forwardToServer(request, { server: { fetch }, span });

  return { response, traceId: span.traceId };
});

it.effect("a failed response carries the trace ID that the Member can pass on", () =>
  Effect.gen(function* () {
    const { response, traceId } = yield* forwardThrough(
      async () => new Response("failed", { status: 500 }),
    );
    const body = yield* Effect.promise(() => response.text());

    assert.strictEqual(response.status, 500);
    assert.strictEqual(response.headers.get("x-trace-id"), traceId);
    assert.strictEqual(body, "failed");
  }),
);

it.effect("the Server receives our trace instead of the visitor's", () =>
  Effect.gen(function* () {
    let forwarded = request;
    const { response, traceId } = yield* forwardThrough(async (received) => {
      forwarded = received;

      return new Response(null);
    });

    assert.include(forwarded.headers.get("traceparent"), traceId);
    assert.isFalse(forwarded.headers.has("tracestate"));
    assert.isFalse(forwarded.headers.has("x-b3-traceid"));
    assert.isFalse(response.headers.has("x-trace-id"));
  }),
);

it.effect("a visitor who leaves also ends the request to the Server", () =>
  Effect.gen(function* () {
    let forwarded = request;
    const pending = yield* Effect.forkScoped(
      forwardThrough((received) => {
        forwarded = received;

        return new Promise(() => {});
      }),
      { startImmediately: true },
    );
    assert.isFalse(forwarded.signal.aborted);

    yield* Fiber.interrupt(pending);

    assert.isTrue(forwarded.signal.aborted);
  }),
);

const handledIn = (millis: number) =>
  reportHandlingTime(Effect.as(TestClock.adjust(millis), new Response(null)));

const waitLogsOf = Effect.fnUntraced(function* (server: {
  readonly startsAfter: number;
  readonly handlesIn: number;
}) {
  const logged: unknown[] = [];
  const logs = Logger.layer([
    Logger.make(({ fiber, message }) => {
      const annotations = fiber.getRef(References.CurrentLogAnnotations);
      logged.push([globalThis.String(message), annotations[web.fields.serverWait]]);
    }),
  ]);
  const context = yield* Effect.context<never>();

  yield* forwardThrough(() =>
    Effect.runPromiseWith(context)(
      Effect.andThen(TestClock.adjust(server.startsAfter), handledIn(server.handlesIn)),
    ),
  ).pipe(Effect.provide(logs));

  return logged;
});

it.effect("a request that stalls before the Server handles it is logged with its wait", () =>
  Effect.gen(function* () {
    const logged = yield* waitLogsOf({ startsAfter: 1200, handlesIn: 300 });

    assert.deepStrictEqual(logged, [[web.messages.serverStalled, 1200]]);
  }),
);

it.effect("a request that the Server itself handles slowly isn't logged as a stall", () =>
  Effect.gen(function* () {
    const logged = yield* waitLogsOf({ startsAfter: 50, handlesIn: 5000 });

    assert.isEmpty(logged);
  }),
);

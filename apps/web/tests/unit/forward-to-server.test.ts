import { assert, it } from "@effect/vitest";
import { Effect, Fiber } from "effect";

import { forwardToServer } from "@/lib/forward-to-server";

const request = new globalThis.Request("https://web.test/api/setup", {
  headers: { tracestate: "public", "x-b3-traceid": "public" },
});

const forwardThrough = (fetch: (request: globalThis.Request) => Promise<Response>) =>
  Effect.gen(function* () {
    const span = yield* Effect.currentSpan;
    const response = yield* forwardToServer(request, { server: { fetch }, span });

    return { response, traceId: span.traceId };
  }).pipe(Effect.withSpan("web.fetch"));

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

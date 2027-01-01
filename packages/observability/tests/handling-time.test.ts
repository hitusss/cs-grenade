import { assert, it } from "@effect/vitest";
import { Effect, Option } from "effect";
import { TestClock } from "effect/testing";

import { handlingTimeOf, reportHandlingTime } from "../src/index.ts";

it.effect("a response says how long its handler took and keeps everything else", () =>
  Effect.gen(function* () {
    const handle = Effect.gen(function* () {
      yield* TestClock.adjust(250);

      return new Response("content", { status: 206, headers: { etag: "version-1" } });
    });

    const response = yield* reportHandlingTime(handle);
    const body = yield* Effect.promise(() => response.text());

    assert.deepStrictEqual(handlingTimeOf(response), Option.some(250));
    assert.strictEqual(response.status, 206);
    assert.strictEqual(response.headers.get("etag"), "version-1");
    assert.strictEqual(body, "content");
  }),
);

it("a response without a readable handling time has none", () => {
  for (const headers of [{}, { "server-timing": "cache;desc=hit" }]) {
    assert.isTrue(Option.isNone(handlingTimeOf(new Response(null, { headers }))));
  }
});

import { assert, it } from "@effect/vitest";
import { assertSome } from "@effect/vitest/utils";
import { Effect, Option } from "effect";
import { TestClock } from "effect/testing";
import { expect, test } from "vite-plus/test";

import { handlingTimeOf, reportHandlingTime } from "../src/index.ts";

it.effect("a response says how long its handler took and keeps everything else", () =>
  Effect.gen(function* () {
    const handle = Effect.gen(function* () {
      yield* TestClock.adjust(250);

      return new Response("content", { status: 206, headers: { etag: "version-1" } });
    });

    const response = yield* reportHandlingTime(handle);
    const body = yield* Effect.promise(() => response.text());

    assertSome(handlingTimeOf(response), 250);
    assert.strictEqual(response.status, 206);
    assert.strictEqual(response.headers.get("etag"), "version-1");
    assert.strictEqual(body, "content");
  }),
);

test("a response without a readable handling time has none", () => {
  for (const headers of [{}, { "server-timing": "cache;desc=hit" }]) {
    expect(handlingTimeOf(new Response(null, { headers }))).toEqual(Option.none());
  }
});

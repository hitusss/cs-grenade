import { assert, it } from "@effect/vitest";
import { Effect, Option, Record } from "effect";
import { describe, expect, test } from "vite-plus/test";

import { database, observeDependency } from "../src/dependency.ts";
import { errorCodeOf } from "../src/error-code.ts";

const failure = (code: string) => new Error("private-canary", { cause: { code } });

describe("Error codes", () => {
  test("a PostgreSQL or system code is found behind the errors that wrap it", () => {
    expect(errorCodeOf(new Error("query", { cause: failure("40001") }))).toEqual(
      Option.some("40001"),
    );
    expect(errorCodeOf(failure("ECONNREFUSED"))).toEqual(Option.some("ECONNREFUSED"));
  });

  test("a refused or lost connection that Workers only describe in words gets its system code", () => {
    for (const [message, code] of [
      ["proxy request failed, cannot connect to the specified address", "ECONNREFUSED"],
      ["Network connection lost.", "ECONNRESET"],
    ] as const) {
      expect(errorCodeOf(new Error("query", { cause: new Error(message) }))).toEqual(
        Option.some(code),
      );
    }
  });

  test("anything that does not look like a code stays out of telemetry", () => {
    const circular: { cause?: unknown } = {};
    circular.cause = circular;

    for (const error of [failure("private-canary"), circular, { code: 42 }, "40001", null]) {
      expect(errorCodeOf(error)).toEqual(Option.none());
    }
  });

  it.effect("a failed database operation records its code and outcome on its span", () =>
    Effect.gen(function* () {
      const span = yield* Effect.currentSpan;
      yield* Effect.fail(failure("23505")).pipe(
        observeDependency(database, { operation: "Maps.insert" }),
        Effect.flip,
      );

      assert.deepInclude(Record.fromEntries(span.attributes), {
        dependency: "database",
        outcome: "failure",
        "error.code": "23505",
      });
    }).pipe(Effect.withSpan("Maps.insert")),
  );
});
